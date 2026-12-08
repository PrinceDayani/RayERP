import { Request, Response } from 'express';
import mongoose from 'mongoose';
import SafetyIncident, {
  IInvestigationAction,
  ISafetyIncident,
  INCIDENT_CATEGORIES,
  INCIDENT_CLASSIFICATIONS,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES
} from '../../../models/SafetyIncident';
import Project from '../../../models/Project';
import User from '../../../models/User';
import { hasPermission } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { startOfZonedDay } from '../../../utils/timezoneHelper';
import { accessibleProjectIds, canUseProject } from '../../quality/shared/access';
import {
  badRequest,
  conflict,
  day,
  dayRange,
  escapeRegex,
  forbidden,
  handle,
  isObjectId,
  list,
  notFound,
  num,
  objectId,
  oneOf,
  optionalObjectId,
  optionalOneOf,
  pageOf,
  paged,
  paramId,
  queryString,
  requiredText,
  text
} from '../../quality/shared/http';
import { discardUpload, sendStoredFile, storeUpload } from '../../quality/shared/uploads';
import { notify } from '../../quality/shared/notify';

const MANAGE = 'safety.manage';
const MAX_PHOTOS = 20;
// Classifications that cannot be closed without a root cause.
const NEEDS_ROOT_CAUSE = ['medical_treatment', 'lost_time', 'fatal'];

const POPULATE = [
  { path: 'reportedBy', select: 'name email' },
  { path: 'project', select: 'name' },
  { path: 'acknowledgedBy', select: 'name' },
  { path: 'resolvedBy', select: 'name' },
  { path: 'closedBy', select: 'name' },
  { path: 'investigation.investigator', select: 'name email' },
  { path: 'investigation.actions.owner', select: 'name email' },
  { path: 'investigation.actions.completedBy', select: 'name' },
  { path: 'photos.uploadedBy', select: 'name' }
];

const incidentUrl = (id: unknown) => `/dashboard/safety/incidents/${id}`;

/** Safety managers see every incident; others those of their projects and their own reports. */
const visibilityFilter = async (user: any): Promise<Record<string, unknown>> => {
  if (await hasPermission(user, MANAGE)) return {};
  const scope = await accessibleProjectIds(user);
  if (scope === 'all') return { $or: [{ project: { $exists: true, $ne: null } }, { reportedBy: user._id }] };
  return { $or: [{ project: { $in: scope } }, { reportedBy: user._id }] };
};

const canSee = async (user: any, incident: Pick<ISafetyIncident, 'project' | 'reportedBy'>) =>
  String(incident.reportedBy) === String(user._id) || (await canUseProject(user, incident.project, MANAGE));

const loadIncident = async (req: Request) => {
  const incident = await SafetyIncident.findById(paramId(req));
  if (!incident || !(await canSee(req.user, incident))) throw notFound('Incident not found');
  return incident;
};

const reply = async (res: Response, incident: ISafetyIncident, status = 200) => {
  await incident.populate(POPULATE);
  res.status(status).json({ success: true, data: incident });
};

const notifyReporter = async (incident: ISafetyIncident, actorId: string, title: string, message: string, type: 'info' | 'success' = 'info') => {
  if (String(incident.reportedBy) === actorId) return;
  await notify([incident.reportedBy], {
    type,
    title,
    message,
    actionUrl: incidentUrl(incident._id),
    metadata: { kind: 'incident', id: String(incident._id) }
  });
};

// ?project ?status (or 'active' = not closed) ?classification ?severity ?category ?from ?to (occurred)
// ?mine=actions (open investigation actions owned by the caller) ?overdue=true (open actions past due) ?q
export const listIncidents = handle('load incidents', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const conditions: Record<string, unknown>[] = [await visibilityFilter(req.user), dayRange(req, 'occurredAt')];
  const project = optionalObjectId(queryString(req, 'project'), 'project');
  if (project) conditions.push({ project: new mongoose.Types.ObjectId(project) });
  const status = queryString(req, 'status');
  if (status === 'active') conditions.push({ status: { $ne: 'closed' } });
  else if (status) conditions.push({ status: oneOf(status, INCIDENT_STATUSES, 'status') });
  const classification = queryString(req, 'classification');
  if (classification === 'unclassified') conditions.push({ classification: { $exists: false } });
  else if (classification) conditions.push({ classification: oneOf(classification, INCIDENT_CLASSIFICATIONS, 'classification') });
  const severity = optionalOneOf(queryString(req, 'severity'), INCIDENT_SEVERITIES, 'severity');
  if (severity) conditions.push({ severity });
  const category = optionalOneOf(queryString(req, 'category'), INCIDENT_CATEGORIES, 'category');
  if (category) conditions.push({ category });
  const openActions: Record<string, unknown> = { status: 'open' };
  if (queryString(req, 'mine') === 'actions') openActions.owner = req.user._id;
  if (queryString(req, 'overdue') === 'true') openActions.dueDate = { $lt: startOfZonedDay() };
  if (Object.keys(openActions).length > 1) conditions.push({ 'investigation.actions': { $elemMatch: openActions } });
  const q = queryString(req, 'q');
  if (q) conditions.push({ description: { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' } });
  const used = conditions.filter(c => Object.keys(c).length);
  const filter = used.length ? { $and: used } : {};
  const [data, total] = await Promise.all([
    SafetyIncident.find(filter)
      .populate([{ path: 'reportedBy', select: 'name' }, { path: 'project', select: 'name' }])
      .sort({ occurredAt: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    SafetyIncident.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const getIncident = handle('load the incident', async (req: Request, res: Response) => {
  await reply(res, await loadIncident(req));
});

// Classification, lost-time days and the project (field reports may not name one).
export const classifyIncident = handle('classify the incident', async (req: Request, res: Response) => {
  const incident = await loadIncident(req);
  if (incident.status === 'closed') throw conflict('A closed incident cannot be changed');
  const body = req.body || {};
  const classification = oneOf(body.classification, INCIDENT_CLASSIFICATIONS, 'classification');
  const lostTimeDays = num(body.lostTimeDays, 'lostTimeDays', { min: 0, max: 6000, integer: true });
  if (classification === 'lost_time' && !lostTimeDays) throw badRequest('Enter the days lost for a lost-time injury');
  if (classification !== 'lost_time' && classification !== 'fatal' && lostTimeDays) {
    throw badRequest('Lost-time days apply only to lost-time or fatal injuries');
  }
  incident.classification = classification;
  incident.lostTimeDays = lostTimeDays;
  if (body.severity !== undefined) incident.severity = oneOf(body.severity, INCIDENT_SEVERITIES, 'severity');
  if (body.project !== undefined) {
    const project = optionalObjectId(body.project, 'project');
    if (project && !(await Project.exists({ _id: project }))) throw badRequest('Project not found');
    incident.set('project', project ? new mongoose.Types.ObjectId(project) : undefined);
  }
  await incident.save();
  logger.info('Incident classified', { incidentId: String(incident._id), classification, userId: String(req.user._id) });
  await reply(res, incident);
});

const readActions = async (raw: unknown, existing: IInvestigationAction[]): Promise<Partial<IInvestigationAction>[]> => {
  const byId = new Map(existing.map(a => [String(a._id), a]));
  const actions = list(raw, 'actions', 50).map((entry: any, i) => {
    const label = `actions[${i}]`;
    if (!entry || typeof entry !== 'object') throw badRequest(`${label} must be an object`);
    const previous = entry._id !== undefined ? byId.get(String(entry._id)) : undefined;
    if (entry._id !== undefined && !previous) throw badRequest(`${label} refers to an unknown action`);
    return {
      ...(previous ? { _id: previous._id, status: previous.status, completedAt: previous.completedAt, completedBy: previous.completedBy, note: previous.note } : {}),
      description: requiredText(entry.description, `${label}.description`, 1000),
      owner: new mongoose.Types.ObjectId(objectId(entry.owner, `${label}.owner`)),
      dueDate: day(entry.dueDate, `${label}.dueDate`, true)
    } as Partial<IInvestigationAction>;
  });
  const owners = [...new Set(actions.map(a => String(a.owner)))];
  if (owners.length && (await User.countDocuments({ _id: { $in: owners }, status: 'active' })) !== owners.length) {
    throw badRequest('Every action owner must be an active user');
  }
  return actions;
};

// Investigation findings and actions. Starting one moves an open or acknowledged incident to investigating.
export const saveInvestigation = handle('save the investigation', async (req: Request, res: Response) => {
  const incident = await loadIncident(req);
  if (incident.status === 'closed') throw conflict('A closed incident cannot be changed');
  const body = req.body || {};
  const current = incident.investigation;
  const investigator = body.investigator !== undefined ? optionalObjectId(body.investigator, 'investigator') : current?.investigator?.toString();
  if (investigator && !(await User.exists({ _id: investigator, status: 'active' }))) throw badRequest('Investigator must be an active user');
  const before = new Set((current?.actions || []).map(a => `${a._id}:${a.owner}`));
  const actions = body.actions !== undefined ? await readActions(body.actions, current?.actions || []) : current?.actions || [];
  const investigation = {
    investigator: investigator ? new mongoose.Types.ObjectId(investigator) : undefined,
    immediateCause: body.immediateCause !== undefined ? text(body.immediateCause, 'immediateCause', 2000) || undefined : current?.immediateCause,
    rootCause: body.rootCause !== undefined ? text(body.rootCause, 'rootCause', 2000) || undefined : current?.rootCause,
    findings: body.findings !== undefined ? text(body.findings, 'findings', 4000) || undefined : current?.findings,
    actions,
    startedAt: current?.startedAt ?? new Date(),
    completedAt: current?.completedAt
  };
  if (body.complete === true) {
    if (!investigation.rootCause) throw badRequest('Record the root cause to complete the investigation');
    investigation.completedAt = investigation.completedAt ?? new Date();
  } else if (body.complete === false) {
    investigation.completedAt = undefined;
  }
  incident.set('investigation', investigation);
  if (incident.status === 'open' || incident.status === 'acknowledged') incident.status = 'investigating';
  await incident.save();

  const newOwners = incident.investigation!.actions
    .filter(a => a.status === 'open' && !before.has(`${a._id}:${a.owner}`))
    .map(a => String(a.owner))
    .filter(id => id !== String(req.user._id));
  if (newOwners.length) {
    await notify(newOwners, {
      type: 'warning',
      title: 'Safety action assigned',
      message: `Incident investigation: ${incident.description.slice(0, 160)}`,
      actionUrl: incidentUrl(incident._id),
      metadata: { kind: 'incident', id: String(incident._id) }
    });
  }
  await reply(res, incident);
});

// The action's owner, or a safety manager, marks an investigation action done or open.
export const updateInvestigationAction = handle('update the action', async (req: Request, res: Response) => {
  const incident = await SafetyIncident.findById(paramId(req));
  const action = incident && isObjectId(req.params.actionId)
    ? incident.investigation?.actions.find(a => String(a._id) === req.params.actionId)
    : undefined;
  if (!incident || !action) throw notFound('Action not found');
  if (String(action.owner) !== String(req.user._id)) {
    if (!(await canSee(req.user, incident))) throw notFound('Action not found');
    if (!(await hasPermission(req.user, MANAGE))) throw forbidden('Only the action owner or a safety manager can update this action');
  }
  if (incident.status === 'closed') throw conflict('A closed incident cannot be changed');
  const status = oneOf(req.body?.status, ['open', 'done'] as const, 'status');
  action.status = status;
  action.completedAt = status === 'done' ? new Date() : undefined;
  action.completedBy = status === 'done' ? (req.user._id as mongoose.Types.ObjectId) : undefined;
  const note = text(req.body?.note, 'note', 1000);
  if (note !== undefined) action.note = note || undefined;
  await incident.save();
  await reply(res, incident);
});

/**
 * Safety-team status changes: acknowledged (from open), investigating, resolved, and closed. Closing
 * needs a classification, every investigation action done, and a root cause for medical-treatment,
 * lost-time and fatal incidents.
 */
export const setIncidentStatus = handle('update the incident', async (req: Request, res: Response) => {
  const incident = await loadIncident(req);
  const status = oneOf(req.body?.status, ['acknowledged', 'investigating', 'resolved', 'closed'] as const, 'status');
  const note = text(req.body?.note, 'note', 1000) || undefined;
  if (incident.status === 'closed') throw conflict('Incident is already closed');
  const me = req.user._id as mongoose.Types.ObjectId;
  const now = new Date();

  if (status === 'acknowledged') {
    if (incident.status !== 'open') throw conflict(`Incident is already ${incident.status}`);
    incident.status = 'acknowledged';
    incident.acknowledgedBy = me;
    incident.acknowledgedAt = now;
  } else if (status === 'investigating') {
    if (incident.status === 'investigating') throw conflict('Incident is already under investigation');
    incident.status = 'investigating';
    if (!incident.investigation) incident.set('investigation', { actions: [], startedAt: now });
  } else if (status === 'resolved') {
    if (incident.status === 'resolved') throw conflict('Incident is already resolved');
    incident.status = 'resolved';
    incident.resolvedBy = me;
    incident.resolvedAt = now;
    if (note) incident.resolutionNote = note;
  } else {
    if (!incident.classification) throw badRequest('Classify the incident before closing it');
    if (incident.investigation?.actions.some(a => a.status !== 'done')) throw badRequest('Every investigation action must be done first');
    if (NEEDS_ROOT_CAUSE.includes(incident.classification) && !incident.investigation?.rootCause) {
      throw badRequest('Record the investigation root cause before closing');
    }
    incident.status = 'closed';
    incident.closedBy = me;
    incident.closedAt = now;
    incident.closureNote = note;
    if (!incident.resolvedAt) {
      incident.resolvedBy = me;
      incident.resolvedAt = now;
    }
  }
  await incident.save();
  logger.info('Incident status changed', { incidentId: String(incident._id), status, userId: String(me) });
  await notifyReporter(
    incident,
    String(me),
    `Safety report ${status === 'investigating' ? 'under investigation' : status}`,
    `${incident.description.slice(0, 160)}${note ? ` - ${note}` : ''}`,
    status === 'closed' || status === 'resolved' ? 'success' : 'info'
  );
  await reply(res, incident);
});

export const uploadIncidentPhotoBySafety = handle('upload the photo', async (req: Request, res: Response) => {
  const incident = await loadIncident(req);
  if (incident.status === 'closed') throw conflict('A closed incident cannot be changed');
  if (incident.photos.length >= MAX_PHOTOS) throw conflict(`An incident can have at most ${MAX_PHOTOS} photos`);
  const photo = await storeUpload(req, 'safety', 'incident', String(incident._id), 'image');
  const updated = await SafetyIncident.findOneAndUpdate(
    { _id: incident._id, status: { $ne: 'closed' }, [`photos.${MAX_PHOTOS - 1}`]: { $exists: false } },
    { $push: { photos: photo } },
    { new: true }
  );
  if (!updated) {
    await discardUpload(photo.path);
    throw conflict('The incident changed; try again');
  }
  await reply(res, updated, 201);
});

export const getIncidentPhotoForSafety = handle('load the photo', async (req: Request, res: Response) => {
  const incident = await SafetyIncident.findById(paramId(req)).select('project reportedBy photos').lean();
  if (!incident || !(await canSee(req.user, incident))) throw notFound('Photo not found');
  const index = incident.photos.findIndex(p => String(p._id) === req.params.photoId);
  sendStoredFile(res, incident.photos[index], `incident-${incident._id}-photo-${index + 1}`);
});
