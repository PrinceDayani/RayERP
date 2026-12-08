import { Request, Response } from 'express';
import mongoose from 'mongoose';
import WorkPermit, { IWorkPermit, OPEN_PERMIT_STATUSES, PERMIT_STATUSES, PERMIT_TYPES } from './WorkPermit';
import User from '../../../models/User';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { hasPermission } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { assertProjectAccess, projectFilter, requireProject } from '../../quality/shared/access';
import {
  badRequest,
  conflict,
  dateTime,
  dayRange,
  escapeRegex,
  forbidden,
  handle,
  list,
  notFound,
  num,
  objectId,
  oneOf,
  optionalOneOf,
  pageOf,
  paged,
  paramId,
  queryString,
  requiredText,
  text
} from '../../quality/shared/http';
import { notify, projectRecipients } from '../../quality/shared/notify';

const MANAGE = 'safety.manage';
const MAX_VALIDITY_MS = 31 * 24 * 60 * 60 * 1000;
// A permit may be started a little before its window opens (crew briefing, isolation checks).
const EARLY_START_MS = 60 * 60 * 1000;

const POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'requestedBy', select: 'name email' },
  { path: 'issuedBy', select: 'name email' },
  { path: 'receiver', select: 'name email' },
  { path: 'closedBy', select: 'name' },
  { path: 'cancelledBy', select: 'name' },
  { path: 'precautions.checkedBy', select: 'name' }
];

const permitUrl = (id: unknown) => `/dashboard/safety/permits/${id}`;

const loadPermit = async (req: Request) => {
  const permit = await WorkPermit.findById(paramId(req));
  if (!permit) throw notFound('Permit not found');
  await assertProjectAccess(req.user, permit.project, MANAGE);
  return permit;
};

const reply = async (res: Response, permit: IWorkPermit, status = 200) => {
  await permit.populate(POPULATE);
  res.status(status).json({ success: true, data: permit });
};

/** The requester, receiver or issuer of the permit, or a safety manager. */
const assertParty = async (req: Request, permit: IWorkPermit) => {
  const me = String(req.user._id);
  if ([permit.requestedBy, permit.receiver, permit.issuedBy].some(id => id && String(id) === me)) return;
  if (!(await hasPermission(req.user, MANAGE))) throw forbidden('Only the permit requester, receiver, issuer or a safety manager can do this');
};

const readWindow = (body: any) => {
  const validFrom = dateTime(body.validFrom, 'validFrom', true)!;
  const validTo = dateTime(body.validTo, 'validTo', true)!;
  if (validTo <= validFrom) throw badRequest('validTo must be after validFrom');
  if (validTo.getTime() - validFrom.getTime() > MAX_VALIDITY_MS) throw badRequest('A permit can be valid for at most 31 days');
  return { validFrom, validTo };
};

const readPrecautions = (raw: unknown) => {
  const items = list(raw, 'precautions', 60).map((p: any, i) => requiredText(typeof p === 'object' && p ? p.item : p, `precautions[${i}]`, 300));
  if (!items.length) throw badRequest('List the precautions to be in place');
  return items.map(item => ({ item, checked: false }));
};

const activeUser = async (id: string, field: string) => {
  if (!(await User.exists({ _id: id, status: 'active' }))) throw badRequest(`${field} must be an active user`);
  return new mongoose.Types.ObjectId(id);
};

const tell = async (permit: IWorkPermit, actorId: string, users: unknown[], title: string, message: string, type: 'info' | 'success' | 'warning' = 'info') => {
  const ids = users.filter(Boolean).map(String).filter(id => id !== actorId);
  if (!ids.length) return;
  await notify(ids, { type, title, message, actionUrl: permitUrl(permit._id), metadata: { kind: 'permit', id: String(permit._id) } });
};

// ?project ?status (or 'open') ?type ?expired=true ?from ?to (valid from) ?q
export const listPermits = handle('load permits', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = {
    ...(await projectFilter(req.user, MANAGE, queryString(req, 'project'))),
    ...dayRange(req, 'validFrom')
  };
  const status = queryString(req, 'status');
  if (status === 'open') filter.status = { $in: OPEN_PERMIT_STATUSES };
  else if (status) filter.status = oneOf(status, PERMIT_STATUSES, 'status');
  const type = optionalOneOf(queryString(req, 'type'), PERMIT_TYPES, 'type');
  if (type) filter.type = type;
  if (queryString(req, 'expired') === 'true') {
    filter.status = { $in: OPEN_PERMIT_STATUSES };
    filter.validTo = { $lt: new Date() };
  }
  const q = queryString(req, 'q');
  if (q) {
    const pattern = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    filter.$or = [{ ptwNumber: pattern }, { location: pattern }, { workDescription: pattern }];
  }
  const [data, total] = await Promise.all([
    WorkPermit.find(filter)
      .select('-precautions')
      .populate([{ path: 'project', select: 'name' }, { path: 'receiver', select: 'name' }, { path: 'requestedBy', select: 'name' }])
      .sort({ validFrom: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    WorkPermit.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const getPermit = handle('load the permit', async (req: Request, res: Response) => {
  await reply(res, await loadPermit(req));
});

export const requestPermit = handle('request the permit', async (req: Request, res: Response) => {
  const body = req.body || {};
  const projectId = objectId(body.project, 'project');
  await requireProject(req.user, projectId, MANAGE);
  const window = readWindow(body);
  if (window.validTo.getTime() <= Date.now()) throw badRequest('The permit window has already ended');
  const permit = await WorkPermit.create({
    ptwNumber: await generateDocumentNumber('PTW'),
    project: projectId,
    type: oneOf(body.type, PERMIT_TYPES, 'type'),
    location: requiredText(body.location, 'location', 200),
    workDescription: requiredText(body.workDescription, 'workDescription', 2000),
    ...window,
    requestedBy: req.user._id,
    receiver: await activeUser(objectId(body.receiver, 'receiver'), 'receiver'),
    workerCount: num(body.workerCount, 'workerCount', { min: 1, max: 1000, integer: true }),
    precautions: readPrecautions(body.precautions)
  });
  logger.info('Permit requested', { permitId: String(permit._id), userId: String(req.user._id) });
  const approvers = (await projectRecipients([MANAGE], MANAGE))(permit.project);
  await tell(permit, String(req.user._id), approvers, `Permit to work requested: ${permit.ptwNumber}`,
    `${permit.type.replace(/_/g, ' ')} at ${permit.location}`, 'warning');
  await reply(res, permit, 201);
});

// Details may change only while the permit awaits approval.
export const updatePermit = handle('update the permit', async (req: Request, res: Response) => {
  const permit = await loadPermit(req);
  if (permit.status !== 'requested') throw conflict('Only a permit awaiting approval can be edited');
  if (String(permit.requestedBy) !== String(req.user._id) && !(await hasPermission(req.user, MANAGE))) {
    throw forbidden('Only the requester or a safety manager can edit this permit');
  }
  const body = req.body || {};
  if (body.type !== undefined) permit.type = oneOf(body.type, PERMIT_TYPES, 'type');
  if (body.location !== undefined) permit.location = requiredText(body.location, 'location', 200);
  if (body.workDescription !== undefined) permit.workDescription = requiredText(body.workDescription, 'workDescription', 2000);
  if (body.validFrom !== undefined || body.validTo !== undefined) {
    Object.assign(permit, readWindow({ validFrom: body.validFrom ?? permit.validFrom.toISOString(), validTo: body.validTo ?? permit.validTo.toISOString() }));
  }
  if (body.receiver !== undefined) permit.receiver = await activeUser(objectId(body.receiver, 'receiver'), 'receiver');
  if (body.workerCount !== undefined) permit.workerCount = num(body.workerCount, 'workerCount', { min: 1, max: 1000, integer: true });
  if (body.precautions !== undefined) permit.set('precautions', readPrecautions(body.precautions));
  await permit.save();
  await reply(res, permit);
});

export const approvePermit = handle('approve the permit', async (req: Request, res: Response) => {
  const permit = await loadPermit(req);
  if (permit.status !== 'requested') throw conflict(`Permit is already ${permit.status}`);
  if (permit.validTo.getTime() <= Date.now()) throw conflict('The permit window has already ended');
  permit.status = 'approved';
  permit.issuedBy = req.user._id as mongoose.Types.ObjectId;
  permit.approvedAt = new Date();
  permit.approvalNote = text(req.body?.note, 'note', 1000) || undefined;
  await permit.save();
  logger.info('Permit approved', { permitId: String(permit._id), userId: String(req.user._id) });
  await tell(permit, String(req.user._id), [permit.requestedBy, permit.receiver], `Permit approved: ${permit.ptwNumber}`,
    'Check every precaution, then start the work under the permit.', 'success');
  await reply(res, permit);
});

// Ticks or clears precautions: { items: [{ _id, checked }] }.
export const checkPrecautions = handle('update the precautions', async (req: Request, res: Response) => {
  const permit = await loadPermit(req);
  await assertParty(req, permit);
  if (permit.status !== 'requested' && permit.status !== 'approved') throw conflict('Precautions are checked before the work starts');
  const now = new Date();
  list(req.body?.items, 'items', 60).forEach((entry: any, i) => {
    const precaution = permit.precautions.find(p => String(p._id) === String(entry?._id));
    if (!precaution) throw badRequest(`items[${i}] refers to an unknown precaution`);
    if (typeof entry.checked !== 'boolean') throw badRequest(`items[${i}].checked must be true or false`);
    precaution.checked = entry.checked;
    precaution.checkedBy = entry.checked ? (req.user._id as mongoose.Types.ObjectId) : undefined;
    precaution.checkedAt = entry.checked ? now : undefined;
  });
  await permit.save();
  await reply(res, permit);
});

// approved -> active, once every precaution is checked and the validity window has opened.
export const activatePermit = handle('start the permit', async (req: Request, res: Response) => {
  const permit = await loadPermit(req);
  await assertParty(req, permit);
  if (permit.status !== 'approved') throw conflict('Only an approved permit can be started');
  const now = Date.now();
  if (now < permit.validFrom.getTime() - EARLY_START_MS) throw conflict('The permit is not valid yet');
  if (now >= permit.validTo.getTime()) throw conflict('The permit has expired; request a new one');
  if (permit.precautions.some(p => !p.checked)) throw badRequest('Check every precaution before starting the work');
  permit.status = 'active';
  permit.activatedAt = new Date();
  await permit.save();
  await reply(res, permit);
});

export const closePermit = handle('close the permit', async (req: Request, res: Response) => {
  const permit = await loadPermit(req);
  await assertParty(req, permit);
  if (permit.status !== 'active' && permit.status !== 'approved') throw conflict(`A ${permit.status} permit cannot be closed`);
  permit.status = 'closed';
  permit.closedBy = req.user._id as mongoose.Types.ObjectId;
  permit.closedAt = new Date();
  permit.closureNote = text(req.body?.note, 'note', 1000) || undefined;
  await permit.save();
  await tell(permit, String(req.user._id), [permit.requestedBy, permit.receiver, permit.issuedBy], `Permit closed: ${permit.ptwNumber}`,
    permit.closureNote || 'Work completed and the area made safe.', 'success');
  await reply(res, permit);
});

// The requester may withdraw a request; a safety manager may cancel any open permit.
export const cancelPermit = handle('cancel the permit', async (req: Request, res: Response) => {
  const permit = await loadPermit(req);
  if (!(OPEN_PERMIT_STATUSES as readonly string[]).includes(permit.status)) throw conflict(`Permit is already ${permit.status}`);
  const isRequester = String(permit.requestedBy) === String(req.user._id);
  if (!(isRequester && permit.status === 'requested') && !(await hasPermission(req.user, MANAGE))) {
    throw forbidden('Only a safety manager can cancel an approved permit');
  }
  permit.status = 'cancelled';
  permit.cancelledBy = req.user._id as mongoose.Types.ObjectId;
  permit.cancelledAt = new Date();
  permit.cancelReason = requiredText(req.body?.reason, 'reason', 500);
  await permit.save();
  await tell(permit, String(req.user._id), [permit.requestedBy, permit.receiver, permit.issuedBy], `Permit cancelled: ${permit.ptwNumber}`,
    permit.cancelReason, 'warning');
  await reply(res, permit);
});
