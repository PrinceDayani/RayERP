import { Request, Response } from 'express';
import mongoose from 'mongoose';
import InspectionTestPlan, { IItpBoqLink, IItpCheckpoint, INSPECTION_TYPES, ITP_STATUSES } from './InspectionTestPlan';
import InspectionRequest from '../inspections/InspectionRequest';
import BOQ from '../../../models/BOQ';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { logger } from '../../../utils/logger';
import { assertProjectAccess, projectFilter, requireProject } from '../shared/access';
import {
  badRequest,
  conflict,
  escapeRegex,
  handle,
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

const MANAGE = 'quality.manage';

const POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'createdBy', select: 'name email' },
  { path: 'updatedBy', select: 'name email' }
];

/** Checkpoints in the order given; existing ones keep their _id, which inspections refer to. */
const readCheckpoints = (raw: unknown, existing: IItpCheckpoint[] = []): Partial<IItpCheckpoint>[] => {
  const entries = list(raw, 'checkpoints', 100);
  const known = new Set(existing.map(c => String(c._id)));
  return entries.map((entry: any, i) => {
    const label = `checkpoints[${i}]`;
    if (!entry || typeof entry !== 'object') throw badRequest(`${label} must be an object`);
    if (entry._id !== undefined && !known.has(String(entry._id))) throw badRequest(`${label} refers to an unknown checkpoint`);
    return {
      ...(entry._id !== undefined ? { _id: new mongoose.Types.ObjectId(String(entry._id)) } : {}),
      sequence: i + 1,
      name: requiredText(entry.name, `${label}.name`, 200),
      acceptanceCriteria: requiredText(entry.acceptanceCriteria, `${label}.acceptanceCriteria`, 1000),
      inspectionType: oneOf(entry.inspectionType, INSPECTION_TYPES, `${label}.inspectionType`),
      responsibleParty: requiredText(entry.responsibleParty, `${label}.responsibleParty`, 120),
      reference: text(entry.reference, `${label}.reference`, 200) || undefined
    };
  });
};

/** A BOQ line of the same project, read-only: its code and description are copied onto the ITP. */
const readBoqLink = async (raw: any, projectId: string): Promise<IItpBoqLink | null> => {
  if (raw === null || raw === '') return null;
  if (typeof raw !== 'object') throw badRequest('boqItem must be an object');
  const boqId = objectId(raw.boq, 'boqItem.boq');
  const itemId = objectId(raw.itemId, 'boqItem.itemId');
  const boq = await BOQ.findOne({ _id: boqId, project: projectId }).select('items._id items.itemCode items.description').lean();
  const item = boq?.items.find((i: any) => String(i._id) === itemId) as any;
  if (!item) throw badRequest('BOQ item not found in this project');
  return {
    boq: new mongoose.Types.ObjectId(boqId),
    itemId: new mongoose.Types.ObjectId(itemId),
    itemCode: item.itemCode,
    description: String(item.description).slice(0, 500)
  };
};

// ?project ?status ?q
export const listItps = handle('load ITPs', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = await projectFilter(req.user, MANAGE, queryString(req, 'project'));
  const status = optionalOneOf(queryString(req, 'status'), ITP_STATUSES, 'status');
  if (status) filter.status = status;
  const q = queryString(req, 'q');
  if (q) {
    const pattern = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    filter.$or = [{ itpNumber: pattern }, { title: pattern }, { activity: pattern }];
  }
  const [data, total] = await Promise.all([
    InspectionTestPlan.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip(page.skip).limit(page.limit).lean(),
    InspectionTestPlan.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

// The plan with inspection counts per checkpoint.
export const getItp = handle('load the ITP', async (req: Request, res: Response) => {
  const itp = await InspectionTestPlan.findById(paramId(req)).populate(POPULATE).lean();
  if (!itp) throw notFound('ITP not found');
  await assertProjectAccess(req.user, (itp.project as any)?._id ?? itp.project, MANAGE);
  const counts = await InspectionRequest.aggregate([
    { $match: { itp: itp._id } },
    {
      $group: {
        _id: '$checkpointId',
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ['$status', 'requested'] }, 1, 0] } },
        approved: { $sum: { $cond: [{ $in: ['$result', ['approved', 'approved_with_comments']] }, 1, 0] } },
        rejected: { $sum: { $cond: [{ $eq: ['$result', 'rejected'] }, 1, 0] } }
      }
    }
  ]);
  const inspections = Object.fromEntries(counts.map(c => [String(c._id), { total: c.total, pending: c.pending, approved: c.approved, rejected: c.rejected }]));
  res.json({ success: true, data: { ...itp, inspections } });
});

export const createItp = handle('create the ITP', async (req: Request, res: Response) => {
  const body = req.body || {};
  const projectId = objectId(body.project, 'project');
  await requireProject(req.user, projectId, MANAGE);
  const boqItem = body.boqItem === undefined ? null : await readBoqLink(body.boqItem, projectId);
  const checkpoints = readCheckpoints(body.checkpoints);
  const status = optionalOneOf(body.status, ITP_STATUSES, 'status') ?? 'draft';
  if (status === 'active' && checkpoints.length === 0) throw badRequest('An active ITP needs at least one checkpoint');
  const itp = await InspectionTestPlan.create({
    itpNumber: await generateDocumentNumber('ITP'),
    project: projectId,
    title: requiredText(body.title, 'title', 200),
    activity: requiredText(body.activity, 'activity', 200),
    boqItem: boqItem || undefined,
    specification: text(body.specification, 'specification', 300) || undefined,
    checkpoints,
    status,
    createdBy: req.user._id,
    updatedBy: req.user._id
  });
  logger.info('ITP created', { itpId: String(itp._id), userId: String(req.user._id) });
  await itp.populate(POPULATE);
  res.status(201).json({ success: true, data: itp });
});

// Checkpoints that inspections already refer to cannot be removed.
export const updateItp = handle('update the ITP', async (req: Request, res: Response) => {
  const itp = await InspectionTestPlan.findById(paramId(req));
  if (!itp) throw notFound('ITP not found');
  await assertProjectAccess(req.user, itp.project, MANAGE);
  const body = req.body || {};
  if (body.title !== undefined) itp.title = requiredText(body.title, 'title', 200);
  if (body.activity !== undefined) itp.activity = requiredText(body.activity, 'activity', 200);
  if (body.specification !== undefined) itp.specification = text(body.specification, 'specification', 300) || undefined;
  if (body.status !== undefined) itp.status = oneOf(body.status, ITP_STATUSES, 'status');
  if (body.boqItem !== undefined) {
    const link = await readBoqLink(body.boqItem, String(itp.project));
    itp.set('boqItem', link || undefined);
  }
  if (body.checkpoints !== undefined) {
    const next = readCheckpoints(body.checkpoints, itp.checkpoints);
    const kept = new Set(next.filter(c => c._id).map(c => String(c._id)));
    const removed = itp.checkpoints.filter(c => !kept.has(String(c._id))).map(c => c._id);
    if (removed.length && (await InspectionRequest.exists({ itp: itp._id, checkpointId: { $in: removed } }))) {
      throw conflict('A checkpoint with inspections cannot be removed');
    }
    itp.set('checkpoints', next);
  }
  if (itp.status === 'active' && itp.checkpoints.length === 0) throw badRequest('An active ITP needs at least one checkpoint');
  itp.updatedBy = req.user._id as mongoose.Types.ObjectId;
  await itp.save();
  logger.info('ITP updated', { itpId: String(itp._id), userId: String(req.user._id) });
  await itp.populate(POPULATE);
  res.json({ success: true, data: itp });
});

