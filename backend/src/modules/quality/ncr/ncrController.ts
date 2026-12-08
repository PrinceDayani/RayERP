import { Request, Response } from 'express';
import mongoose from 'mongoose';
import NonConformanceReport, {
  INcrAction,
  INonConformanceReport,
  NCR_ACTION_TYPES,
  NCR_SEVERITIES,
  NCR_SOURCES,
  NCR_STATUSES
} from './NonConformanceReport';
import User from '../../../models/User';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { startOfZonedDay } from '../../../utils/timezoneHelper';
import { assertProjectAccess, projectFilter, requireProject } from '../shared/access';
import {
  badRequest,
  conflict,
  day,
  escapeRegex,
  forbidden,
  handle,
  isObjectId,
  list,
  notFound,
  objectId,
  oneOf,
  optionalOneOf,
  pageOf,
  paged,
  paramId,
  queryString,
  requiredText,
  text
} from '../shared/http';
import { IStoredFile, discardUpload, sendStoredFile, storeUpload } from '../shared/uploads';
import { notify } from '../shared/notify';

const MANAGE = 'quality.manage';
const MAX_PHOTOS = 20;

const POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'raisedBy', select: 'name email' },
  { path: 'verifiedBy', select: 'name email' },
  { path: 'closedBy', select: 'name email' },
  { path: 'actions.owner', select: 'name email' },
  { path: 'actions.completedBy', select: 'name email' },
  { path: 'photos.uploadedBy', select: 'name' }
];

const ncrUrl = (id: unknown) => `/dashboard/quality/ncrs/${id}`;

/** Refuses ids that are not active users. */
const assertActiveUsers = async (ids: string[]) => {
  const unique = [...new Set(ids)];
  if (!unique.length) return;
  const found = await User.countDocuments({ _id: { $in: unique }, status: 'active' });
  if (found !== unique.length) throw badRequest('Every action owner must be an active user');
};

/**
 * Actions from the request, keeping the _id and completion record of actions that already exist.
 * New actions start open.
 */
const readActions = async (raw: unknown, existing: INcrAction[] = []): Promise<Partial<INcrAction>[]> => {
  const entries = list(raw, 'actions', 50);
  const byId = new Map(existing.map(a => [String(a._id), a]));
  const actions = entries.map((entry: any, i) => {
    const label = `actions[${i}]`;
    if (!entry || typeof entry !== 'object') throw badRequest(`${label} must be an object`);
    const previous = entry._id !== undefined ? byId.get(String(entry._id)) : undefined;
    if (entry._id !== undefined && !previous) throw badRequest(`${label} refers to an unknown action`);
    const owner = objectId(entry.owner, `${label}.owner`);
    return {
      ...(previous ? { _id: previous._id, status: previous.status, completedAt: previous.completedAt, completedBy: previous.completedBy, note: previous.note } : {}),
      type: oneOf(entry.type, NCR_ACTION_TYPES, `${label}.type`),
      description: requiredText(entry.description, `${label}.description`, 1000),
      owner: new mongoose.Types.ObjectId(owner),
      dueDate: day(entry.dueDate, `${label}.dueDate`, true)
    } as Partial<INcrAction>;
  });
  await assertActiveUsers(actions.map(a => String(a.owner)));
  return actions;
};

const notifyNewOwners = async (ncr: INonConformanceReport, before: INcrAction[], actorId: string) => {
  const previous = new Set(before.map(a => `${a._id}:${a.owner}`));
  const owners = ncr.actions
    .filter(a => a.status === 'open' && !previous.has(`${a._id}:${a.owner}`))
    .map(a => String(a.owner))
    .filter(id => id !== actorId);
  if (!owners.length) return;
  await notify(owners, {
    type: 'warning',
    title: `NCR action assigned: ${ncr.ncrNumber}`,
    message: `${ncr.title}. Open the NCR for the action and its due date.`,
    actionUrl: ncrUrl(ncr._id),
    metadata: { kind: 'ncr', id: String(ncr._id) }
  });
};

export interface NcrSeed {
  project: mongoose.Types.ObjectId | string;
  source: (typeof NCR_SOURCES)[number];
  sourceId?: mongoose.Types.ObjectId | string;
  title: string;
  description: string;
  location?: string;
  severity: (typeof NCR_SEVERITIES)[number];
  rootCause?: string;
  actions?: Partial<INcrAction>[];
  photos?: IStoredFile[];
}

/** Creates an NCR with the next NCR number and tells the action owners. */
export const createNcrRecord = async (seed: NcrSeed, raisedBy: mongoose.Types.ObjectId | string) => {
  const ncr = await NonConformanceReport.create({
    ...seed,
    actions: seed.actions || [],
    photos: seed.photos || [],
    ncrNumber: await generateDocumentNumber('NCR'),
    raisedBy
  });
  logger.info('NCR raised', { ncrId: String(ncr._id), source: seed.source, userId: String(raisedBy) });
  await notifyNewOwners(ncr, [], String(raisedBy));
  return ncr;
};

const loadNcr = async (req: Request) => {
  const ncr = await NonConformanceReport.findById(paramId(req));
  if (!ncr) throw notFound('NCR not found');
  await assertProjectAccess(req.user, ncr.project, MANAGE);
  return ncr;
};

const reply = async (res: Response, ncr: INonConformanceReport, status = 200) => {
  await ncr.populate(POPULATE);
  res.status(status).json({ success: true, data: ncr });
};

// ?project ?status (or 'active' = not closed) ?severity ?source ?mine=actions ?overdue=true ?q
export const listNcrs = handle('load NCRs', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = await projectFilter(req.user, MANAGE, queryString(req, 'project'));
  const status = queryString(req, 'status');
  if (status === 'active') filter.status = { $ne: 'closed' };
  else if (status) filter.status = oneOf(status, NCR_STATUSES, 'status');
  const severity = optionalOneOf(queryString(req, 'severity'), NCR_SEVERITIES, 'severity');
  if (severity) filter.severity = severity;
  const source = optionalOneOf(queryString(req, 'source'), NCR_SOURCES, 'source');
  if (source) filter.source = source;
  const openActions: Record<string, unknown> = { status: 'open' };
  if (queryString(req, 'mine') === 'actions') openActions.owner = req.user._id;
  if (queryString(req, 'overdue') === 'true') openActions.dueDate = { $lt: startOfZonedDay() };
  if (Object.keys(openActions).length > 1) filter.actions = { $elemMatch: openActions };
  const q = queryString(req, 'q');
  if (q) {
    const pattern = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    filter.$or = [{ ncrNumber: pattern }, { title: pattern }, { location: pattern }];
  }
  const [data, total] = await Promise.all([
    NonConformanceReport.find(filter)
      .populate([{ path: 'project', select: 'name' }, { path: 'raisedBy', select: 'name' }, { path: 'actions.owner', select: 'name' }])
      .sort({ createdAt: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    NonConformanceReport.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const getNcr = handle('load the NCR', async (req: Request, res: Response) => {
  await reply(res, await loadNcr(req));
});

export const createNcr = handle('raise the NCR', async (req: Request, res: Response) => {
  const body = req.body || {};
  const projectId = objectId(body.project, 'project');
  await requireProject(req.user, projectId, MANAGE);
  const source = optionalOneOf(body.source, ['observation', 'audit'] as const, 'source') ?? 'observation';
  const ncr = await createNcrRecord(
    {
      project: projectId,
      source,
      title: requiredText(body.title, 'title', 200),
      description: requiredText(body.description, 'description', 4000),
      location: text(body.location, 'location', 200),
      severity: oneOf(body.severity, NCR_SEVERITIES, 'severity'),
      rootCause: text(body.rootCause, 'rootCause', 2000),
      actions: await readActions(body.actions)
    },
    req.user._id as mongoose.Types.ObjectId
  );
  await reply(res, ncr, 201);
});

// Edits while the NCR is not closed. Changing actions after "action taken" reopens it when any
// action is left open.
export const updateNcr = handle('update the NCR', async (req: Request, res: Response) => {
  const ncr = await loadNcr(req);
  if (ncr.status === 'closed') throw conflict('A closed NCR cannot be changed');
  const body = req.body || {};
  if (body.title !== undefined) ncr.title = requiredText(body.title, 'title', 200);
  if (body.description !== undefined) ncr.description = requiredText(body.description, 'description', 4000);
  if (body.location !== undefined) ncr.location = text(body.location, 'location', 200);
  if (body.severity !== undefined) ncr.severity = oneOf(body.severity, NCR_SEVERITIES, 'severity');
  if (body.rootCause !== undefined) ncr.rootCause = text(body.rootCause, 'rootCause', 2000);
  const before = ncr.actions.map(a => ({ _id: a._id, owner: a.owner }) as INcrAction);
  if (body.actions !== undefined) {
    ncr.set('actions', await readActions(body.actions, ncr.actions));
    if (ncr.status !== 'open' && ncr.actions.some(a => a.status === 'open')) {
      ncr.status = 'open';
      ncr.actionTakenAt = undefined;
      ncr.verifiedBy = undefined;
      ncr.verifiedAt = undefined;
    }
  }
  await ncr.save();
  await notifyNewOwners(ncr, before, String(req.user._id));
  await reply(res, ncr);
});

// The action's owner, or anyone with quality.inspect, marks an action done (or reopens it).
export const updateNcrAction = handle('update the action', async (req: Request, res: Response) => {
  const ncr = await NonConformanceReport.findById(paramId(req));
  if (!ncr) throw notFound('NCR not found');
  const action = isObjectId(req.params.actionId) ? ncr.actions.find(a => String(a._id) === req.params.actionId) : undefined;
  if (!action) throw notFound('Action not found');
  const isOwner = String(action.owner) === String(req.user._id);
  if (!isOwner) {
    await assertProjectAccess(req.user, ncr.project, MANAGE);
    if (!(await hasPermission(req.user, 'quality.inspect'))) throw forbidden('Only the action owner or a quality inspector can update this action');
  }
  if (ncr.status === 'closed') throw conflict('A closed NCR cannot be changed');
  const status = oneOf(req.body?.status, ['open', 'done'] as const, 'status');
  const note = text(req.body?.note, 'note', 1000);
  if (status === 'done') {
    action.status = 'done';
    action.completedAt = new Date();
    action.completedBy = req.user._id as mongoose.Types.ObjectId;
  } else {
    action.status = 'open';
    action.completedAt = undefined;
    action.completedBy = undefined;
    if (ncr.status !== 'open') {
      ncr.status = 'open';
      ncr.actionTakenAt = undefined;
      ncr.verifiedBy = undefined;
      ncr.verifiedAt = undefined;
    }
  }
  if (note !== undefined) action.note = note || undefined;
  await ncr.save();
  if (status === 'done' && String(ncr.raisedBy) !== String(req.user._id)) {
    await notify([ncr.raisedBy], {
      type: 'info',
      title: `NCR action done: ${ncr.ncrNumber}`,
      message: action.description.slice(0, 200),
      actionUrl: ncrUrl(ncr._id),
      metadata: { kind: 'ncr', id: String(ncr._id) }
    });
  }
  await reply(res, ncr);
});

// open -> action_taken (every action done, at least one corrective) -> verified; either can go back to open.
export const setNcrStatus = handle('update the NCR status', async (req: Request, res: Response) => {
  const ncr = await loadNcr(req);
  const status = oneOf(req.body?.status, ['open', 'action_taken', 'verified'] as const, 'status');
  if (ncr.status === 'closed') throw conflict('A closed NCR cannot be changed');
  if (status === 'action_taken') {
    if (ncr.status !== 'open') throw conflict(`NCR is already ${ncr.status.replace('_', ' ')}`);
    if (!ncr.actions.some(a => a.type === 'corrective')) throw badRequest('Add at least one corrective action first');
    if (ncr.actions.some(a => a.status !== 'done')) throw badRequest('Every action must be done first');
    ncr.status = 'action_taken';
    ncr.actionTakenAt = new Date();
  } else if (status === 'verified') {
    if (ncr.status !== 'action_taken') throw conflict('Only an NCR with action taken can be verified');
    ncr.status = 'verified';
    ncr.verifiedBy = req.user._id as mongoose.Types.ObjectId;
    ncr.verifiedAt = new Date();
  } else {
    if (ncr.status === 'open') throw conflict('NCR is already open');
    ncr.status = 'open';
    ncr.actionTakenAt = undefined;
    ncr.verifiedBy = undefined;
    ncr.verifiedAt = undefined;
  }
  await ncr.save();
  if (String(ncr.raisedBy) !== String(req.user._id)) {
    await notify([ncr.raisedBy], {
      type: 'info',
      title: `NCR ${ncr.ncrNumber}: ${status.replace('_', ' ')}`,
      message: ncr.title,
      actionUrl: ncrUrl(ncr._id),
      metadata: { kind: 'ncr', id: String(ncr._id) }
    });
  }
  await reply(res, ncr);
});

// verified -> closed, by quality.approve; never by the raiser unless an administrator.
export const closeNcr = handle('close the NCR', async (req: Request, res: Response) => {
  const ncr = await loadNcr(req);
  if (ncr.status === 'closed') throw conflict('NCR is already closed');
  if (ncr.status !== 'verified') throw conflict('Verify the corrective action before closing');
  if (String(ncr.raisedBy) === String(req.user._id) && !(await isAdmin(req.user))) {
    throw forbidden('An NCR is closed by someone other than the person who raised it');
  }
  ncr.status = 'closed';
  ncr.closedBy = req.user._id as mongoose.Types.ObjectId;
  ncr.closedAt = new Date();
  ncr.closureNote = text(req.body?.note, 'note', 1000) || undefined;
  await ncr.save();
  logger.info('NCR closed', { ncrId: String(ncr._id), userId: String(req.user._id) });
  await notify([ncr.raisedBy, ...ncr.actions.map(a => a.owner)].filter(id => String(id) !== String(req.user._id)), {
    type: 'success',
    title: `NCR closed: ${ncr.ncrNumber}`,
    message: ncr.title,
    actionUrl: ncrUrl(ncr._id),
    metadata: { kind: 'ncr', id: String(ncr._id) }
  });
  await reply(res, ncr);
});

export const uploadNcrPhoto = handle('upload the photo', async (req: Request, res: Response) => {
  const ncr = await loadNcr(req);
  if (ncr.status === 'closed') throw conflict('A closed NCR cannot be changed');
  if (ncr.photos.length >= MAX_PHOTOS) throw conflict(`An NCR can have at most ${MAX_PHOTOS} photos`);
  const photo = await storeUpload(req, 'quality', 'ncr', String(ncr._id), 'image');
  const updated = await NonConformanceReport.findOneAndUpdate(
    { _id: ncr._id, status: { $ne: 'closed' }, [`photos.${MAX_PHOTOS - 1}`]: { $exists: false } },
    { $push: { photos: photo } },
    { new: true }
  );
  if (!updated) {
    await discardUpload(photo.path);
    throw conflict('The NCR changed; try again');
  }
  await reply(res, updated, 201);
});

export const getNcrPhoto = handle('load the photo', async (req: Request, res: Response) => {
  const ncr = await NonConformanceReport.findById(paramId(req)).select('project ncrNumber photos').lean();
  if (!ncr) throw notFound('Photo not found');
  await assertProjectAccess(req.user, ncr.project, MANAGE);
  const index = ncr.photos.findIndex(p => String(p._id) === req.params.photoId);
  sendStoredFile(res, ncr.photos[index], `${ncr.ncrNumber}-photo-${index + 1}`);
});
