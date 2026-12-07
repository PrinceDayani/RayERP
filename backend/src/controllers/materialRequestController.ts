import { Request, Response } from 'express';
import MaterialRequest, { IMaterialItem, MATERIAL_REQUEST_PRIORITIES, MATERIAL_REQUEST_STATUSES } from '../models/MaterialRequest';
import {
  isApprover,
  isManagement,
  loadViewer,
  managementUserIds,
  notifyUsers,
  reviewerUserIdsFor,
  scopeFor,
  scopeUserIds
} from '../services/hierarchyService';
import { logger } from '../utils/logger';

const PAGE_SIZE = 30;
const MAX_ITEMS = 50;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const REQUEST_ID = /^[A-Za-z0-9_-]{16,64}$/;
const POPULATE = [
  { path: 'requestedBy', select: 'name email' },
  { path: 'project', select: 'name' },
  { path: 'decidedBy', select: 'name' }
];

const pageOf = (req: Request) => Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);

const parseItems = (raw: unknown): IMaterialItem[] | null => {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_ITEMS) return null;
  const items: IMaterialItem[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'object' || entry === null) return null;
    const { name, quantity, unit } = entry as Record<string, unknown>;
    if (typeof name !== 'string' || !name.trim()) return null;
    if (typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0) return null;
    if (unit !== undefined && unit !== null && typeof unit !== 'string') return null;
    items.push({
      name: name.trim().slice(0, 120),
      quantity,
      unit: typeof unit === 'string' && unit.trim() ? unit.trim().slice(0, 20) : undefined
    });
  }
  return items;
};

const describeItems = (items: IMaterialItem[]) =>
  items.map(i => [i.quantity, i.unit, i.name].filter(Boolean).join(' ')).join(', ').slice(0, 280);

// Create a request (any signed-in user); management decides, the requester's leader is informed.
// A repeat with the same Idempotency-Key returns the request the first attempt created (200).
export const createMaterialRequest = async (req: Request, res: Response) => {
  try {
    const requestId = req.get('Idempotency-Key') ?? req.body.clientRequestId;
    if (requestId !== undefined && (typeof requestId !== 'string' || !REQUEST_ID.test(requestId))) {
      return res.status(400).json({ success: false, message: 'Idempotency-Key must be 16-64 letters, digits, dashes or underscores' });
    }
    const replay = async () => {
      const earlier = requestId
        ? await MaterialRequest.findOne({ requestedBy: req.user._id, clientRequestId: requestId }).populate(POPULATE)
        : null;
      if (earlier) res.json({ success: true, data: earlier });
      return !!earlier;
    };
    if (await replay()) return;

    const { project, neededBy, priority, notes } = req.body;
    const items = parseItems(req.body.items);
    if (!items) {
      return res.status(400).json({ success: false, message: `items: 1-${MAX_ITEMS} entries, each with a name and a quantity above 0` });
    }
    if (project !== undefined && project !== null && project !== '' && (typeof project !== 'string' || !OBJECT_ID.test(project))) {
      return res.status(400).json({ success: false, message: 'Invalid project id' });
    }
    const needed = neededBy ? new Date(neededBy) : undefined;
    if (needed && isNaN(needed.getTime())) {
      return res.status(400).json({ success: false, message: 'neededBy must be a date' });
    }
    if (priority !== undefined && !MATERIAL_REQUEST_PRIORITIES.includes(priority)) {
      return res.status(400).json({ success: false, message: "priority must be 'normal' or 'urgent'" });
    }
    if (notes !== undefined && notes !== null && typeof notes !== 'string') {
      return res.status(400).json({ success: false, message: 'notes must be text' });
    }

    let request;
    try {
      request = await MaterialRequest.create({
        requestedBy: req.user._id,
        project: project || undefined,
        items,
        neededBy: needed,
        priority: priority ?? 'normal',
        notes: typeof notes === 'string' && notes.trim() ? notes.trim() : undefined,
        clientRequestId: requestId
      });
    } catch (error: any) {
      // A concurrent copy of this request got there first.
      if (error?.code === 11000 && error?.keyPattern?.clientRequestId && (await replay())) return;
      throw error;
    }
    await request.populate(POPULATE);

    const viewer = await loadViewer(String(req.user._id));
    const recipients = new Set(await managementUserIds());
    if (viewer.employee) (await reviewerUserIdsFor(String(viewer.employee._id))).forEach(id => recipients.add(id));
    recipients.delete(String(req.user._id));
    const urgent = request.priority === 'urgent';
    await notifyUsers(recipients, {
      type: urgent ? 'warning' : 'info',
      priority: urgent ? 'high' : 'medium',
      title: urgent ? 'Urgent material request' : 'Material request to review',
      message: `${(request.requestedBy as any)?.name ?? 'Site'}: ${describeItems(items)}`,
      metadata: { kind: 'material', id: String(request._id) }
    });

    res.status(201).json({ success: true, data: request });
  } catch (error) {
    logger.error('Error creating material request', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error creating material request' });
  }
};

export const getMyMaterialRequests = async (req: Request, res: Response) => {
  try {
    const page = pageOf(req);
    const filter = { requestedBy: req.user._id };
    const [requests, total] = await Promise.all([
      MaterialRequest.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      MaterialRequest.countDocuments(filter)
    ]);
    res.json({ success: true, data: requests, pagination: { page, limit: PAGE_SIZE, total } });
  } catch (error) {
    logger.error('Error fetching own material requests', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching material requests' });
  }
};

// Team leaders see their team's requests; management sees everyone's and may decide.
export const getMaterialRequestsForReview = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    if (!(await isApprover(viewer))) {
      return res.status(403).json({ success: false, message: 'Reviewer access required' });
    }
    const status = typeof req.query.status === 'string' ? req.query.status : 'pending';
    if (!MATERIAL_REQUEST_STATUSES.includes(status as any)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    const users = await scopeUserIds(await scopeFor(viewer));
    const filter = {
      status,
      requestedBy: users === 'all' ? { $ne: viewer.userId } : { $in: users.filter(u => u !== viewer.userId) }
    };
    const page = pageOf(req);
    const [requests, total] = await Promise.all([
      MaterialRequest.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      MaterialRequest.countDocuments(filter)
    ]);
    res.json({
      success: true,
      data: requests,
      pagination: { page, limit: PAGE_SIZE, total },
      canDecide: isManagement(viewer)
    });
  } catch (error) {
    logger.error('Error fetching material requests for review', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching material requests' });
  }
};

// approve / reject a pending request, or mark an approved one fulfilled. Management only.
export const decideMaterialRequest = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    if (!isManagement(viewer)) {
      return res.status(403).json({ success: false, message: 'Only management can decide material requests' });
    }
    const { action, note } = req.body;
    if (!['approve', 'reject', 'fulfil'].includes(action)) {
      return res.status(400).json({ success: false, message: "action must be 'approve', 'reject' or 'fulfil'" });
    }
    const request = OBJECT_ID.test(req.params.id) ? await MaterialRequest.findById(req.params.id) : null;
    if (!request) {
      return res.status(404).json({ success: false, message: 'Material request not found' });
    }
    if (String(request.requestedBy) === viewer.userId) {
      return res.status(403).json({ success: false, message: 'You cannot decide your own request' });
    }
    const allowed = action === 'fulfil' ? request.status === 'approved' : request.status === 'pending';
    if (!allowed) {
      return res.status(400).json({ success: false, message: `Cannot ${action} a request that is ${request.status}` });
    }

    request.status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'fulfilled';
    if (action !== 'fulfil') request.set('decidedBy', viewer.userId);
    request.decidedAt = new Date();
    if (typeof note === 'string' && note.trim()) request.decisionNote = note.trim().slice(0, 500);
    await request.save();
    await request.populate(POPULATE);

    await notifyUsers([String((request.requestedBy as any)?._id ?? request.requestedBy)], {
      type: request.status === 'rejected' ? 'warning' : 'success',
      title: `Material request ${request.status}`,
      message: `${describeItems(request.items)}${request.decisionNote ? ` - ${request.decisionNote}` : ''}`,
      metadata: { kind: 'material', id: String(request._id) }
    });

    res.json({ success: true, data: request });
  } catch (error) {
    logger.error('Error deciding material request', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error updating material request' });
  }
};

/** The caller's own request in one of [from], moved to [to] atomically; null when it is not theirs or not in [from]. */
const moveOwnRequest = (req: Request, from: string[], to: Record<string, unknown>) =>
  OBJECT_ID.test(req.params.id)
    ? MaterialRequest.findOneAndUpdate(
        { _id: req.params.id, requestedBy: req.user._id, status: { $in: from } },
        { $set: to },
        { new: true }
      ).populate(POPULATE)
    : Promise.resolve(null);

const refusal = async (req: Request, res: Response, action: string) => {
  const current = OBJECT_ID.test(req.params.id)
    ? await MaterialRequest.findOne({ _id: req.params.id, requestedBy: req.user._id }).select('status').lean()
    : null;
  if (!current) return res.status(404).json({ success: false, message: 'Material request not found' });
  return res.status(409).json({ success: false, message: `Cannot ${action} a request that is ${current.status}` });
};

// The requester withdraws their own request while management has not decided it yet.
export const cancelMyMaterialRequest = async (req: Request, res: Response) => {
  try {
    const request = await moveOwnRequest(req, ['pending'], { status: 'cancelled', cancelledAt: new Date() });
    if (!request) return refusal(req, res, 'cancel');
    logger.info('Material request cancelled', { requestId: String(request._id), userId: String(req.user._id) });
    res.json({ success: true, data: request });
  } catch (error) {
    logger.error('Error cancelling material request', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error updating material request' });
  }
};

// The requester confirms the materials reached site, once the request was approved or fulfilled.
export const markMaterialRequestReceived = async (req: Request, res: Response) => {
  try {
    const { note } = req.body;
    if (note !== undefined && note !== null && typeof note !== 'string') {
      return res.status(400).json({ success: false, message: 'note must be text' });
    }
    const receivedNote = typeof note === 'string' && note.trim() ? note.trim().slice(0, 500) : undefined;
    const request = await moveOwnRequest(req, ['approved', 'fulfilled'], {
      status: 'received',
      receivedAt: new Date(),
      ...(receivedNote ? { receivedNote } : {})
    });
    if (!request) return refusal(req, res, 'mark as received');
    logger.info('Material request received', { requestId: String(request._id), userId: String(req.user._id) });
    res.json({ success: true, data: request });
  } catch (error) {
    logger.error('Error marking material request received', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error updating material request' });
  }
};
