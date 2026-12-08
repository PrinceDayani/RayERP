import { Request, Response } from 'express';
import mongoose from 'mongoose';
import SafetyAudit, { AUDIT_RESPONSES, AUDIT_TYPES, IAuditItem, ISafetyAudit } from './SafetyAudit';
import User from '../../../models/User';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { hasPermission } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { startOfZonedDay } from '../../../utils/timezoneHelper';
import { assertProjectAccess, projectFilter, requireProject } from '../../quality/shared/access';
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
const MAX_PHOTOS = 30;

const POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'auditor', select: 'name email' },
  { path: 'createdBy', select: 'name' },
  { path: 'items.action.owner', select: 'name email' },
  { path: 'items.action.completedBy', select: 'name' },
  { path: 'photos.uploadedBy', select: 'name' }
];

const auditUrl = (id: unknown) => `/dashboard/safety/audits/${id}`;

/** Compliant share of the answered, applicable items, to one decimal; undefined when none are answered. */
export const auditScore = (items: Pick<IAuditItem, 'response'>[]) => {
  const compliant = items.filter(i => i.response === 'compliant').length;
  const scored = compliant + items.filter(i => i.response === 'non_compliant').length;
  return scored ? Math.round((compliant / scored) * 1000) / 10 : undefined;
};

/** Checklist items in order; existing items keep their _id (photos and actions refer to it) and action. */
const readItems = (raw: unknown, existing: IAuditItem[] = []) => {
  const byId = new Map(existing.map(i => [String(i._id), i]));
  return list(raw, 'items', 200).map((entry: any, i) => {
    const label = `items[${i}]`;
    if (!entry || typeof entry !== 'object') throw badRequest(`${label} must be an object`);
    const previous = entry._id !== undefined ? byId.get(String(entry._id)) : undefined;
    if (entry._id !== undefined && !previous) throw badRequest(`${label} refers to an unknown item`);
    const response = optionalOneOf(entry.response, AUDIT_RESPONSES, `${label}.response`);
    if (previous?.action && response !== 'non_compliant') throw badRequest(`${label} has a corrective action, so it stays non-compliant`);
    return {
      ...(previous ? { _id: previous._id, action: previous.action } : {}),
      category: text(entry.category, `${label}.category`, 100) || undefined,
      item: requiredText(entry.item, `${label}.item`, 300),
      response,
      observation: text(entry.observation, `${label}.observation`, 1000) || undefined
    };
  });
};

const loadAudit = async (req: Request) => {
  const audit = await SafetyAudit.findById(paramId(req));
  if (!audit) throw notFound('Audit not found');
  await assertProjectAccess(req.user, audit.project, MANAGE);
  return audit;
};

const reply = async (res: Response, audit: ISafetyAudit, status = 200) => {
  await audit.populate(POPULATE);
  res.status(status).json({ success: true, data: audit });
};

// ?project ?status ?type ?from ?to (audit day) ?mine=actions (open corrective actions owned by the caller)
// ?overdue=true (open corrective actions past due) ?q
export const listAudits = handle('load audits', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = {
    ...(await projectFilter(req.user, MANAGE, queryString(req, 'project'))),
    ...dayRange(req, 'auditDate')
  };
  const status = optionalOneOf(queryString(req, 'status'), ['draft', 'completed'] as const, 'status');
  if (status) filter.status = status;
  const type = optionalOneOf(queryString(req, 'type'), AUDIT_TYPES, 'type');
  if (type) filter.type = type;
  const openAction: Record<string, unknown> = { 'action.status': 'open' };
  if (queryString(req, 'mine') === 'actions') openAction['action.owner'] = req.user._id;
  if (queryString(req, 'overdue') === 'true') openAction['action.dueDate'] = { $lt: startOfZonedDay() };
  if (Object.keys(openAction).length > 1) filter.items = { $elemMatch: openAction };
  const q = queryString(req, 'q');
  if (q) {
    const pattern = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    filter.$or = [{ auditNumber: pattern }, { title: pattern }, { area: pattern }];
  }
  const [data, total] = await Promise.all([
    SafetyAudit.find(filter)
      .select('-items -photos')
      .populate([{ path: 'project', select: 'name' }, { path: 'auditor', select: 'name' }])
      .sort({ auditDate: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    SafetyAudit.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const getAudit = handle('load the audit', async (req: Request, res: Response) => {
  await reply(res, await loadAudit(req));
});

export const createAudit = handle('create the audit', async (req: Request, res: Response) => {
  const body = req.body || {};
  const projectId = objectId(body.project, 'project');
  await requireProject(req.user, projectId, MANAGE);
  const auditor = optionalObjectId(body.auditor, 'auditor') ?? String(req.user._id);
  if (!(await User.exists({ _id: auditor, status: 'active' }))) throw badRequest('auditor must be an active user');
  const items = readItems(body.items);
  const audit = await SafetyAudit.create({
    auditNumber: await generateDocumentNumber('SA'),
    project: projectId,
    type: optionalOneOf(body.type, AUDIT_TYPES, 'type') ?? 'audit',
    title: requiredText(body.title, 'title', 200),
    auditDate: day(body.auditDate, 'auditDate', true),
    area: text(body.area, 'area', 200) || undefined,
    auditor,
    items,
    summary: text(body.summary, 'summary', 2000) || undefined,
    score: auditScore(items),
    createdBy: req.user._id
  });
  logger.info('Safety audit created', { auditId: String(audit._id), userId: String(req.user._id) });
  await reply(res, audit, 201);
});

export const updateAudit = handle('update the audit', async (req: Request, res: Response) => {
  const audit = await loadAudit(req);
  if (audit.status === 'completed') throw conflict('A completed audit cannot be edited');
  const body = req.body || {};
  if (body.title !== undefined) audit.title = requiredText(body.title, 'title', 200);
  if (body.type !== undefined) audit.type = oneOf(body.type, AUDIT_TYPES, 'type');
  if (body.auditDate !== undefined) audit.auditDate = day(body.auditDate, 'auditDate', true)!;
  if (body.area !== undefined) audit.area = text(body.area, 'area', 200) || undefined;
  if (body.summary !== undefined) audit.summary = text(body.summary, 'summary', 2000) || undefined;
  if (body.auditor !== undefined) {
    const auditor = objectId(body.auditor, 'auditor');
    if (!(await User.exists({ _id: auditor, status: 'active' }))) throw badRequest('auditor must be an active user');
    audit.auditor = new mongoose.Types.ObjectId(auditor);
  }
  if (body.items !== undefined) {
    const items = readItems(body.items, audit.items);
    const kept = new Set(items.filter(i => i._id).map(i => String(i._id)));
    if (audit.photos.some(p => p.item && !kept.has(String(p.item)))) throw conflict('Remove the photos of an item before removing the item');
    audit.set('items', items);
  }
  audit.score = auditScore(audit.items);
  await audit.save();
  await reply(res, audit);
});

// Locks the checklist once every item is answered.
export const completeAudit = handle('complete the audit', async (req: Request, res: Response) => {
  const audit = await loadAudit(req);
  if (audit.status === 'completed') throw conflict('Audit is already completed');
  if (!audit.items.length) throw badRequest('Add checklist items first');
  if (audit.items.some(i => !i.response)) throw badRequest('Answer every checklist item first');
  audit.status = 'completed';
  audit.completedAt = new Date();
  audit.score = auditScore(audit.items);
  await audit.save();
  await reply(res, audit);
});

const findItem = (audit: ISafetyAudit, itemId: string) => {
  const item = isObjectId(itemId) ? audit.items.find(i => String(i._id) === itemId) : undefined;
  if (!item) throw notFound('Checklist item not found');
  return item;
};

// Corrective action on a non-compliant item; replaces an action that is still open.
export const raiseAuditAction = handle('raise the corrective action', async (req: Request, res: Response) => {
  const audit = await loadAudit(req);
  const item = findItem(audit, req.params.itemId);
  if (item.response !== 'non_compliant') throw badRequest('Corrective actions are raised on non-compliant items');
  if (item.action?.status === 'done') throw conflict('This item already has a completed action');
  const owner = objectId(req.body?.owner, 'owner');
  if (!(await User.exists({ _id: owner, status: 'active' }))) throw badRequest('owner must be an active user');
  item.action = {
    description: requiredText(req.body?.description, 'description', 1000),
    owner: new mongoose.Types.ObjectId(owner),
    dueDate: day(req.body?.dueDate, 'dueDate', true)!,
    status: 'open',
    raisedBy: req.user._id as mongoose.Types.ObjectId,
    raisedAt: new Date()
  };
  await audit.save();
  if (owner !== String(req.user._id)) {
    await notify([owner], {
      type: 'warning',
      title: `Safety corrective action: ${audit.auditNumber}`,
      message: `${item.item}: ${item.action.description.slice(0, 160)}`,
      actionUrl: auditUrl(audit._id),
      metadata: { kind: 'safety-audit', id: String(audit._id) }
    });
  }
  await reply(res, audit);
});

// The action's owner, or a safety manager, marks it done or open.
export const updateAuditAction = handle('update the corrective action', async (req: Request, res: Response) => {
  const audit = await SafetyAudit.findById(paramId(req));
  if (!audit) throw notFound('Audit not found');
  const item = findItem(audit, req.params.itemId);
  if (!item.action) throw notFound('No corrective action on this item');
  if (String(item.action.owner) !== String(req.user._id)) {
    await assertProjectAccess(req.user, audit.project, MANAGE);
    if (!(await hasPermission(req.user, MANAGE))) throw forbidden('Only the action owner or a safety manager can update this action');
  }
  const status = oneOf(req.body?.status, ['open', 'done'] as const, 'status');
  item.action.status = status;
  item.action.completedAt = status === 'done' ? new Date() : undefined;
  item.action.completedBy = status === 'done' ? (req.user._id as mongoose.Types.ObjectId) : undefined;
  const note = text(req.body?.note, 'note', 1000);
  if (note !== undefined) item.action.note = note || undefined;
  audit.markModified('items');
  await audit.save();
  await reply(res, audit);
});

// Observation photo (multipart field 'file'), optionally for one checklist item (form field 'item').
export const uploadAuditPhoto = handle('upload the photo', async (req: Request, res: Response) => {
  const audit = await loadAudit(req);
  if (audit.photos.length >= MAX_PHOTOS) throw conflict(`An audit can have at most ${MAX_PHOTOS} photos`);
  const itemId = optionalObjectId(req.body?.item, 'item');
  if (itemId) findItem(audit, itemId);
  const photo = await storeUpload(req, 'safety', 'audit', String(audit._id), 'image');
  const updated = await SafetyAudit.findOneAndUpdate(
    { _id: audit._id, [`photos.${MAX_PHOTOS - 1}`]: { $exists: false } },
    { $push: { photos: { ...photo, item: itemId ? new mongoose.Types.ObjectId(itemId) : undefined } } },
    { new: true }
  );
  if (!updated) {
    await discardUpload(photo.path);
    throw conflict(`An audit can have at most ${MAX_PHOTOS} photos`);
  }
  await reply(res, updated, 201);
});

export const getAuditPhoto = handle('load the photo', async (req: Request, res: Response) => {
  const audit = await SafetyAudit.findById(paramId(req)).select('project auditNumber photos').lean();
  if (!audit) throw notFound('Photo not found');
  await assertProjectAccess(req.user, audit.project, MANAGE);
  const index = audit.photos.findIndex(p => String(p._id) === req.params.photoId);
  sendStoredFile(res, audit.photos[index], `${audit.auditNumber}-photo-${index + 1}`);
});
