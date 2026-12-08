import { Request, Response } from 'express';
import MaterialRequest, { MATERIAL_REQUEST_PRIORITIES, MATERIAL_REQUEST_STATUSES } from '../../../models/MaterialRequest';
import RequestForQuotation from './RequestForQuotation';
import Project from '../../../models/Project';
import { notifyUsers } from '../../../services/hierarchyService';
import { assertProjectAccess, projectScope } from '../shared/access';
import {
  badRequest, conflict, forbidden, handler, lineArray, notFound, oneOf, optionalDate, optionalObjectId,
  pagination, paramId, positiveNumber, queryEnum, queryId, sameId, searchRegex, text
} from '../shared/http';
import { isRoot } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';

/**
 * Web side of the material requests the Ray Site field app raises (POST /api/material-requests).
 * Same collection and shape; access here follows procurement permissions and project access.
 */

const VIEW_ALL = ['procurement.manage', 'procurement.approve'];
const POPULATE = [
  { path: 'requestedBy', select: 'name email' },
  { path: 'project', select: 'name jobNumber' },
  { path: 'decidedBy', select: 'name' }
];

const describe = (items: { name: string; quantity: number; unit?: string }[]) =>
  items.map(i => [i.quantity, i.unit, i.name].filter(Boolean).join(' ')).join(', ').slice(0, 280);

export const listMaterialRequests = handler('list material requests', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const scope = await projectScope(req.user, VIEW_ALL);
  const conditions: Record<string, unknown>[] = [];
  if (scope !== 'all') conditions.push({ $or: [{ project: { $in: scope } }, { project: null }, { requestedBy: req.user._id }] });
  const status = queryEnum(req, 'status', MATERIAL_REQUEST_STATUSES);
  if (status) conditions.push({ status });
  const priority = queryEnum(req, 'priority', MATERIAL_REQUEST_PRIORITIES);
  if (priority) conditions.push({ priority });
  const project = queryId(req, 'project');
  if (project) conditions.push({ project });
  const q = searchRegex(req.query.q);
  if (q) conditions.push({ $or: [{ 'items.name': q }, { notes: q }] });
  const filter = conditions.length ? { $and: conditions } : {};
  const [rows, total] = await Promise.all([
    MaterialRequest.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    MaterialRequest.countDocuments(filter)
  ]);
  const rfqs = await RequestForQuotation.find({ 'lines.materialRequest': { $in: rows.map(r => r._id) }, status: { $ne: 'cancelled' } })
    .select('rfqNumber status lines.materialRequest lines.mrLine').lean();
  res.json({
    success: true,
    data: rows.map(r => ({
      ...r,
      rfqs: rfqs
        .filter(f => f.lines.some(l => sameId(l.materialRequest, r._id)))
        .map(f => ({
          _id: f._id,
          rfqNumber: f.rfqNumber,
          status: f.status,
          mrLines: f.lines.filter(l => sameId(l.materialRequest, r._id) && l.mrLine !== undefined).map(l => l.mrLine)
        }))
    })),
    pagination: { page, limit, total }
  });
});

/** Raise a request from the web; lines usually name an item from the item master. */
export const createMaterialRequest = handler('create the material request', async (req: Request, res: Response) => {
  const body = req.body || {};
  const project = optionalObjectId(body.project, 'project');
  if (project) {
    if (!(await Project.exists({ _id: project }))) throw badRequest('Project not found');
    await assertProjectAccess(req.user, project, VIEW_ALL);
  }
  const items = lineArray(body.items, 'items', 50).map((line, i) => ({
    name: text(line.name, `item ${i + 1} name`, 120, true)!,
    quantity: positiveNumber(line.quantity, `item ${i + 1} quantity`),
    unit: text(line.unit, `item ${i + 1} unit`, 20)
  }));
  const request = await MaterialRequest.create({
    requestedBy: req.user._id,
    project,
    items,
    neededBy: optionalDate(body.neededBy, 'neededBy'),
    priority: body.priority === undefined ? 'normal' : oneOf(body.priority, MATERIAL_REQUEST_PRIORITIES, 'priority'),
    notes: text(body.notes, 'notes', 1000)
  });
  logger.info('Material request raised from the web', { userId: String(req.user._id), requestId: String(request._id) });
  res.status(201).json({ success: true, data: request });
});

/** approve / reject a pending request, or mark an approved one fulfilled. Not on one's own request unless Root. */
export const decideMaterialRequest = handler('update the material request', async (req: Request, res: Response) => {
  const action = oneOf(req.body?.action, ['approve', 'reject', 'fulfil'] as const, 'action');
  const note = text(req.body?.note, 'note', 500);
  if (action === 'reject' && !note) throw badRequest('Give a reason for rejecting');
  const request = await MaterialRequest.findById(paramId(req, 'Material request'));
  if (!request) throw notFound('Material request');
  await assertProjectAccess(req.user, request.project, VIEW_ALL);
  if (sameId(request.requestedBy, req.user._id) && !isRoot(req.user)) throw forbidden('You cannot decide your own request');
  const allowed = action === 'fulfil' ? request.status === 'approved' : request.status === 'pending';
  if (!allowed) throw conflict(`Cannot ${action} a request that is ${request.status}`);

  request.status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'fulfilled';
  if (action !== 'fulfil') request.set('decidedBy', req.user._id);
  request.decidedAt = new Date();
  if (note) request.decisionNote = note;
  await request.save();
  await request.populate(POPULATE);
  logger.info('Material request decided', { userId: String(req.user._id), requestId: String(request._id), status: request.status });

  try {
    await notifyUsers([String((request.requestedBy as any)?._id ?? request.requestedBy)], {
      type: request.status === 'rejected' ? 'warning' : 'success',
      title: `Material request ${request.status}`,
      message: `${describe(request.items)}${request.decisionNote ? ` - ${request.decisionNote}` : ''}`,
      metadata: { kind: 'material', id: String(request._id) }
    });
  } catch (error: any) {
    logger.warn('Material request notification failed', { requestId: String(request._id), message: error?.message });
  }

  res.json({ success: true, data: request });
});

export const getMaterialRequest = handler('load the material request', async (req: Request, res: Response) => {
  const request = await MaterialRequest.findById(paramId(req, 'Material request')).populate(POPULATE).lean();
  if (!request) throw notFound('Material request');
  const projectId = (request.project as any)?._id;
  if (!sameId((request.requestedBy as any)?._id, req.user._id)) await assertProjectAccess(req.user, projectId, VIEW_ALL);
  res.json({ success: true, data: request });
});
