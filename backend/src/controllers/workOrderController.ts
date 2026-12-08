import { Request, Response } from 'express';
import WorkOrder, { IWorkOrderItem } from '../models/WorkOrder';
import Project from '../models/Project';
import Contact from '../models/Contact';
import BOQ from '../models/BOQ';
import { checkProjectApproval, ensureProjectAccess, hasProjectAccess } from '../modules/projects/permissions/permissionController';
import SubcontractBill from '../modules/contracts/SubcontractBill';
import { PAYMENT_ACCOUNTS, recordWorkOrderPayment as postWorkOrderPayment } from '../modules/contracts/subcontractService';
import { ContractError, ensureSystemAccounts, inTransaction } from '../modules/contracts/contractsHelpers';
import { GlPostingError } from '../utils/glPosting';
import { logger } from '../utils/logger';

const OBJECT_ID = /^[a-f\d]{24}$/i;
const PAYMENT_METHODS = ['bank-transfer', 'cheque', 'cash', 'upi', 'other'];
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

// Descriptive fields may change while the work order is open; scope and money only while it is a draft.
const OPEN_FIELDS = ['title', 'description', 'startDate', 'endDate', 'paymentTerms', 'notes'] as const;
const DRAFT_FIELDS = ['items', 'totalAmount', 'retentionPercentage', 'boqId', 'currency'] as const;

const generateWONumber = async (): Promise<string> => {
  const count = await WorkOrder.countDocuments();
  return `WO-${String(count + 1).padStart(5, '0')}`;
};

/**
 * Validated work-order items, amount = quantity x rate. An item keeps its _id when it matches an
 * existing one (measurements and bills refer to it); a BOQ link must point into the given BOQ.
 */
const parseItems = async (
  raw: unknown,
  boqId: unknown,
  projectId: unknown,
  existing: any[] = []
): Promise<{ items?: Partial<IWorkOrderItem>[]; error?: string }> => {
  if (!Array.isArray(raw)) return { error: 'items must be a list' };
  if (raw.length > 200) return { error: 'A work order can have at most 200 items' };
  let boqItems: Set<string> | null = null;
  if (raw.some((row: any) => row && row.boqItemId)) {
    if (!boqId || !OBJECT_ID.test(String(boqId))) return { error: 'Choose the BOQ when linking items to BOQ items' };
    const boq = await BOQ.findOne({ _id: String(boqId), project: projectId }).select('items._id').lean();
    if (!boq) return { error: 'BOQ not found on this project' };
    boqItems = new Set(boq.items.map((item: any) => String(item._id)));
  }
  const existingIds = new Set(existing.map(item => String(item._id)));
  const items: Partial<IWorkOrderItem>[] = [];
  for (const [index, row] of raw.entries()) {
    if (!row || typeof row !== 'object') return { error: `Item ${index + 1} is not valid` };
    const description = typeof row.description === 'string' ? row.description.trim() : '';
    const unit = typeof row.unit === 'string' ? row.unit.trim() : '';
    const quantity = Number(row.quantity);
    const unitRate = Number(row.unitRate);
    if (!description || description.length > 1000) return { error: `Item ${index + 1} needs a description of up to 1000 characters` };
    if (!unit || unit.length > 30) return { error: `Item ${index + 1} needs a unit of up to 30 characters` };
    if (!Number.isFinite(quantity) || quantity < 0) return { error: `Item ${index + 1} quantity must be a number of 0 or more` };
    if (!Number.isFinite(unitRate) || unitRate < 0) return { error: `Item ${index + 1} rate must be a number of 0 or more` };
    const item: any = { description, unit, quantity, unitRate, amount: round2(quantity * unitRate) };
    if (row.boqItemId) {
      if (!OBJECT_ID.test(String(row.boqItemId)) || !boqItems!.has(String(row.boqItemId))) {
        return { error: `Item ${index + 1} links to a BOQ item that is not in the chosen BOQ` };
      }
      item.boqItemId = String(row.boqItemId);
    }
    if (row._id && existingIds.has(String(row._id))) item._id = row._id;
    items.push(item);
  }
  return { items };
};

/** The work order value: as given, else the sum of its items; never less than that sum. */
const resolveTotal = (value: unknown, items: Partial<IWorkOrderItem>[]): { total?: number; error?: string } => {
  const itemsTotal = round2(items.reduce((sum, item) => sum + (item.amount || 0), 0));
  if (value === undefined || value === null || value === '') {
    return items.length ? { total: itemsTotal } : { error: 'totalAmount is required when there are no items' };
  }
  const total = Number(value);
  if (!Number.isFinite(total) || total < 0) return { error: 'totalAmount must be a number of 0 or more' };
  if (items.length && total + 0.005 < itemsTotal) return { error: `totalAmount cannot be less than the items total of ${itemsTotal}` };
  return { total: round2(total) };
};

const validRetention = (value: unknown): number | null => {
  if (value === undefined || value === null || value === '') return 0;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};

export const createWorkOrder = async (req: Request, res: Response) => {
  try {
    const {
      projectId, subcontractorId, boqId, title, description,
      items, totalAmount, retentionPercentage, currency,
      startDate, endDate, paymentTerms, notes
    } = req.body;

    if (!OBJECT_ID.test(String(projectId)) || !OBJECT_ID.test(String(subcontractorId))) {
      return res.status(400).json({ message: 'projectId and subcontractorId must be valid ids' });
    }
    if (typeof title !== 'string' || !title.trim()) return res.status(400).json({ message: 'title is required' });

    const project = await Project.findById(projectId);
    if (!project) return res.status(404).json({ message: 'Project not found' });

    const hasAccess = await hasProjectAccess(req.user?._id, projectId);
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

    const subcontractor = await Contact.findById(subcontractorId);
    if (!subcontractor) return res.status(404).json({ message: 'Subcontractor not found' });

    if (boqId && !(OBJECT_ID.test(String(boqId)) && await BOQ.exists({ _id: String(boqId), project: projectId }))) {
      return res.status(400).json({ message: 'BOQ not found on this project' });
    }
    const parsed = items === undefined ? { items: [] } : await parseItems(items, boqId, projectId);
    if (parsed.error) return res.status(400).json({ message: parsed.error });
    const total = resolveTotal(totalAmount, parsed.items!);
    if (total.error) return res.status(400).json({ message: total.error });
    const retention = validRetention(retentionPercentage);
    if (retention === null) return res.status(400).json({ message: 'retentionPercentage must be from 0 to 100' });

    const woNumber = await generateWONumber();

    const workOrder = new WorkOrder({
      woNumber,
      project: projectId,
      subcontractor: subcontractorId,
      subcontractorName: subcontractor.name,
      boq: boqId || undefined,
      title: title.trim(),
      description,
      items: parsed.items,
      totalAmount: total.total,
      retentionPercentage: retention,
      currency: currency || 'INR',
      startDate,
      endDate,
      paymentTerms,
      notes,
      createdBy: req.user?._id
    });

    await workOrder.save();
    res.status(201).json({ message: 'Work order created', workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error creating work order', error: error.message });
  }
};

export const getWorkOrdersByProject = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    const { status } = req.query;

    const hasAccess = await hasProjectAccess(req.user?._id, projectId);
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

    const query: any = { project: projectId };
    if (typeof status === 'string' && status) query.status = status;

    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(200, Math.max(1, parseInt(String(req.query.limit ?? '100'), 10) || 100));

    const [workOrders, total] = await Promise.all([
      WorkOrder.find(query)
        .populate('project', 'name')
        .populate('subcontractor', 'name phone email company')
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      WorkOrder.countDocuments(query)
    ]);

    res.json({ workOrders, pagination: { total, page, limit, pages: Math.ceil(total / limit) } });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching work orders', error: error.message });
  }
};

export const getWorkOrderById = async (req: Request, res: Response) => {
  try {
    const workOrder = await WorkOrder.findById(req.params.id)
      .populate('project', 'name status currency')
      .populate('subcontractor', 'name phone email company address')
      .populate('boq', 'version overallProgress')
      .populate('createdBy', 'name email')
      .populate('approvedBy', 'name email')
      .populate('payments.recordedBy', 'name email');

    if (!workOrder) return res.status(404).json({ message: 'Work order not found' });
    if (!(await ensureProjectAccess(req, res, (workOrder.project as any)?._id ?? workOrder.project))) return;
    res.json({ workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching work order', error: error.message });
  }
};

export const updateWorkOrder = async (req: Request, res: Response) => {
  try {
    const workOrder = await WorkOrder.findById(req.params.id);
    if (!workOrder) return res.status(404).json({ message: 'Work order not found' });

    const hasAccess = await hasProjectAccess(req.user?._id, workOrder.project.toString());
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

    if (['closed', 'cancelled'].includes(workOrder.status)) {
      return res.status(400).json({ message: 'Cannot update closed or cancelled work order' });
    }

    const body = req.body || {};
    const isDraft = workOrder.status === 'draft';
    if (!isDraft && DRAFT_FIELDS.some(key => body[key] !== undefined)) {
      return res.status(400).json({ message: 'Items, amounts, retention and the BOQ can change only while the work order is a draft' });
    }

    for (const key of OPEN_FIELDS) {
      if (body[key] !== undefined) (workOrder as any)[key] = body[key];
    }
    if (isDraft) {
      const boqId = body.boqId !== undefined ? body.boqId || undefined : workOrder.boq;
      if (body.boqId && !(OBJECT_ID.test(String(body.boqId)) && await BOQ.exists({ _id: String(body.boqId), project: workOrder.project }))) {
        return res.status(400).json({ message: 'BOQ not found on this project' });
      }
      let items = workOrder.items as Partial<IWorkOrderItem>[];
      if (body.items !== undefined) {
        const parsed = await parseItems(body.items, boqId, workOrder.project, workOrder.items);
        if (parsed.error) return res.status(400).json({ message: parsed.error });
        items = parsed.items!;
        workOrder.set('items', items);
      }
      if (body.items !== undefined || body.totalAmount !== undefined) {
        const total = resolveTotal(body.totalAmount ?? (body.items !== undefined ? undefined : workOrder.totalAmount), items);
        if (total.error) return res.status(400).json({ message: total.error });
        workOrder.totalAmount = total.total!;
      }
      if (body.retentionPercentage !== undefined) {
        const retention = validRetention(body.retentionPercentage);
        if (retention === null) return res.status(400).json({ message: 'retentionPercentage must be from 0 to 100' });
        workOrder.retentionPercentage = retention;
      }
      if (body.boqId !== undefined) workOrder.boq = boqId;
      if (body.currency !== undefined) workOrder.currency = body.currency;
    }

    await workOrder.save();
    res.json({ message: 'Work order updated', workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error updating work order', error: error.message });
  }
};

export const submitWorkOrderForApproval = async (req: Request, res: Response) => {
  try {
    const workOrder = await WorkOrder.findById(req.params.id);
    if (!workOrder) return res.status(404).json({ message: 'Work order not found' });

    if (!(await ensureProjectAccess(req, res, workOrder.project))) return;

    if (workOrder.status !== 'draft') {
      return res.status(400).json({ message: 'Only draft work orders can be submitted' });
    }

    workOrder.status = 'pending-approval';
    workOrder.approvalStatus = 'pending';
    await workOrder.save();
    res.json({ message: 'Work order submitted for approval', workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error submitting work order', error: error.message });
  }
};

export const approveWorkOrder = async (req: Request, res: Response) => {
  try {
    const workOrder = await WorkOrder.findById(req.params.id);
    if (!workOrder) return res.status(404).json({ message: 'Work order not found' });

    const hasAccess = await hasProjectAccess(req.user?._id, workOrder.project.toString());
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

    if (workOrder.status !== 'pending-approval') {
      return res.status(400).json({ message: 'Only pending work orders can be approved' });
    }

    const refusal = await checkProjectApproval(req.user, workOrder.project, 'workorders.approve', workOrder.createdBy);
    if (refusal) return res.status(403).json({ message: refusal });

    workOrder.status = 'approved';
    workOrder.approvalStatus = 'approved';
    workOrder.approvedBy = req.user?._id;
    workOrder.approvedDate = new Date();
    await workOrder.save();
    res.json({ message: 'Work order approved', workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error approving work order', error: error.message });
  }
};

export const rejectWorkOrder = async (req: Request, res: Response) => {
  try {
    const workOrder = await WorkOrder.findById(req.params.id);
    if (!workOrder) return res.status(404).json({ message: 'Work order not found' });

    if (workOrder.status !== 'pending-approval') {
      return res.status(400).json({ message: 'Only pending work orders can be rejected' });
    }

    const refusal = await checkProjectApproval(req.user, workOrder.project, 'workorders.approve');
    if (refusal) return res.status(403).json({ message: refusal });

    workOrder.status = 'draft';
    workOrder.approvalStatus = 'rejected';
    workOrder.rejectionReason = req.body.rejectionReason;
    await workOrder.save();
    res.json({ message: 'Work order rejected', workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error rejecting work order', error: error.message });
  }
};

export const issueWorkOrder = async (req: Request, res: Response) => {
  try {
    const workOrder = await WorkOrder.findById(req.params.id);
    if (!workOrder) return res.status(404).json({ message: 'Work order not found' });

    if (!(await ensureProjectAccess(req, res, workOrder.project))) return;

    if (workOrder.status !== 'approved') {
      return res.status(400).json({ message: 'Only approved work orders can be issued' });
    }

    workOrder.status = 'issued';
    await workOrder.save();
    res.json({ message: 'Work order issued', workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error issuing work order', error: error.message });
  }
};

export const updateWorkOrderStatus = async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    const workOrder = await WorkOrder.findById(req.params.id);
    if (!workOrder) return res.status(404).json({ message: 'Work order not found' });

    const hasAccess = await hasProjectAccess(req.user?._id, workOrder.project.toString());
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

    const validTransitions: Record<string, string[]> = {
      'issued': ['in-progress', 'cancelled'],
      'in-progress': ['completed', 'cancelled'],
      'completed': ['closed']
    };

    const allowed = validTransitions[workOrder.status];
    if (!allowed || !allowed.includes(status)) {
      return res.status(400).json({ message: `Cannot transition from ${workOrder.status} to ${status}` });
    }

    workOrder.status = status;
    await workOrder.save();
    res.json({ message: `Work order status updated to ${status}`, workOrder });
  } catch (error: any) {
    res.status(500).json({ message: 'Error updating status', error: error.message });
  }
};

/**
 * Pays the subcontractor and posts it: against an approved subcontractor bill (subcontractBillId),
 * on account, or as an advance to be recovered through later bills. See recordWorkOrderPayment
 * in the contracts module for the accounts.
 */
export const recordWorkOrderPayment = async (req: Request, res: Response) => {
  try {
    const { amount, paymentDate, paymentReference, paymentMethod, notes, kind, subcontractBillId } = req.body || {};

    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      return res.status(400).json({ message: 'Invalid payment amount' });
    }
    const method = paymentMethod || 'bank-transfer';
    if (!PAYMENT_METHODS.includes(method)) return res.status(400).json({ message: 'Invalid payment method' });
    const paymentKind = kind || 'on-account';
    if (!['on-account', 'advance'].includes(paymentKind)) return res.status(400).json({ message: 'kind must be on-account or advance' });
    if (subcontractBillId !== undefined && subcontractBillId !== '' && !OBJECT_ID.test(String(subcontractBillId))) {
      return res.status(400).json({ message: 'subcontractBillId must be a valid id' });
    }
    const date = paymentDate ? new Date(paymentDate) : new Date();
    if (isNaN(date.getTime()) || date.getTime() > Date.now() + 24 * 3600 * 1000) {
      return res.status(400).json({ message: 'paymentDate must be a date that is not in the future' });
    }
    const reference = typeof paymentReference === 'string' ? paymentReference.trim().slice(0, 100) || undefined : undefined;
    const note = typeof notes === 'string' ? notes.trim().slice(0, 500) || undefined : undefined;

    const current = await WorkOrder.findById(req.params.id).select('project').lean();
    if (!current) return res.status(404).json({ message: 'Work order not found' });
    const hasAccess = await hasProjectAccess(req.user?._id, current.project.toString());
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

    await ensureSystemAccounts(PAYMENT_ACCOUNTS);
    const workOrder = await inTransaction(async session => {
      const wo = await WorkOrder.findById(req.params.id).session(session);
      if (!wo) throw new ContractError(404, 'Work order not found');
      const bill = subcontractBillId
        ? await SubcontractBill.findOne({ _id: String(subcontractBillId), workOrder: wo._id }).session(session)
        : undefined;
      if (subcontractBillId && !bill) throw new ContractError(404, 'Subcontractor bill not found on this work order');
      await postWorkOrderPayment(
        wo,
        { amount: value, date, method, reference, notes: note, kind: bill ? 'bill' : paymentKind, bill: bill || undefined },
        req.user?._id,
        session
      );
      return wo;
    });
    logger.info('Work order payment recorded', { workOrderId: String(workOrder._id), amount: value, kind: subcontractBillId ? 'bill' : paymentKind });
    res.json({ message: 'Payment recorded', workOrder });
  } catch (error: any) {
    if (error instanceof ContractError || error instanceof GlPostingError) {
      return res.status(error.status).json({ message: error.message });
    }
    logger.error('Work order payment failed', { message: error?.message });
    res.status(500).json({ message: 'Error recording payment' });
  }
};

export const getWorkOrderAnalytics = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;

    const hasAccess = await hasProjectAccess(req.user?._id, projectId);
    if (!hasAccess) return res.status(403).json({ message: 'Access denied' });

    const workOrders = await WorkOrder.find({ project: projectId });

    const analytics = {
      totalWorkOrders: workOrders.length,
      totalContractValue: workOrders.reduce((s, w) => s + w.totalAmount, 0),
      totalPaid: workOrders.reduce((s, w) => s + w.totalPaid, 0),
      totalOutstanding: workOrders.reduce((s, w) => s + w.totalOutstanding, 0),
      totalRetention: workOrders.reduce((s, w) => s + w.retentionAmount, 0),
      byStatus: {
        draft: workOrders.filter(w => w.status === 'draft').length,
        pendingApproval: workOrders.filter(w => w.status === 'pending-approval').length,
        approved: workOrders.filter(w => w.status === 'approved').length,
        issued: workOrders.filter(w => w.status === 'issued').length,
        inProgress: workOrders.filter(w => w.status === 'in-progress').length,
        completed: workOrders.filter(w => w.status === 'completed').length,
        closed: workOrders.filter(w => w.status === 'closed').length,
        cancelled: workOrders.filter(w => w.status === 'cancelled').length
      }
    };

    res.json({ analytics });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching analytics', error: error.message });
  }
};
