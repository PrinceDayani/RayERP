import { Request, Response } from 'express';
import MilestoneBilling from '../models/MilestoneBilling';
import BOQ from '../models/BOQ';
import Project from '../models/Project';
import InvoiceSequence from '../models/InvoiceSequence';
import ChartOfAccount from '../models/ChartOfAccount';
import {
  accessibleProjectsFilter,
  checkProjectApproval,
  ensureProjectAccess,
  hasProjectAccess
} from '../modules/projects/permissions/permissionController';
import { calculateMilestoneProgress } from '../utils/boqCalculations';
import { GlPostingError, postJournal } from '../utils/glPosting';
import { ensureSystemAccounts } from '../modules/contracts/contractsHelpers';
import { logger } from '../utils/logger';

// Fields a draft billing may change; status, amounts paid and invoice details follow the workflow.
const BILLING_UPDATE_FIELDS = [
  'milestoneName', 'billingType', 'paymentSchedules', 'billingItems', 'totalContractValue',
  'retentionPercentage', 'currency', 'paymentTerms', 'notes'
] as const;
const SCHEDULE_UPDATE_FIELDS = ['milestoneName', 'dueDate', 'percentage', 'amount', 'notes'] as const;
const SCHEDULE_MANUAL_STATUSES = ['pending', 'overdue', 'cancelled'];

/**
 * The asset account a receipt lands in: the given chart-of-accounts id when it is an active,
 * postable asset account, else Cash for cash receipts and Bank otherwise. Null when the id is unusable.
 */
const receiptAccount = async (bankAccount: unknown, paymentMethod: string): Promise<string | null> => {
  if (bankAccount === undefined || bankAccount === null || bankAccount === '') return paymentMethod === 'cash' ? 'CASH' : 'BANK';
  if (typeof bankAccount !== 'string' || !/^[a-f\d]{24}$/i.test(bankAccount)) return null;
  const account = await ChartOfAccount.findOne({
    _id: bankAccount, type: 'ASSET', isGroup: { $ne: true }, isActive: { $ne: false }, allowPosting: { $ne: false }
  }).select('_id').lean();
  return account ? String(account._id) : null;
};

export const getAllBillings = async (req: Request, res: Response) => {
  try {
    const { status, approvalStatus, projectId, page = '1', limit = '50' } = req.query;
    
    // Only billings of projects the caller can access.
    const query: any = { $and: [await accessibleProjectsFilter(req.user)] };
    if (status) query.status = status;
    if (approvalStatus) query.approvalStatus = approvalStatus;
    if (projectId) query.project = projectId;
    
    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit as string, 10) || 50));
    const skip = (pageNum - 1) * limitNum;
    
    const [billings, total] = await Promise.all([
      MilestoneBilling.find(query)
        .populate('project', 'name status')
        .populate('boq', 'version overallProgress')
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      MilestoneBilling.countDocuments(query)
    ]);
    
    res.json({ 
      billings,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching billings', error: error.message });
  }
};

export const createMilestoneBilling = async (req: Request, res: Response) => {
  const session = await MilestoneBilling.startSession();
  session.startTransaction();
  
  try {
    const { 
      projectId, 
      boqId, 
      milestoneId, 
      milestoneName,
      billingType,
      paymentSchedules,
      billingItems,
      totalContractValue,
      retentionPercentage,
      currency,
      paymentTerms,
      notes
    } = req.body;
    
    const project = await Project.findById(projectId).session(session);
    if (!project) {
      await session.abortTransaction();
      return res.status(404).json({ message: 'Project not found' });
    }
    
    const hasAccess = await hasProjectAccess(req.user?._id, projectId);
    if (!hasAccess) {
      await session.abortTransaction();
      return res.status(403).json({ message: 'Access denied: You do not have permission to create billing for this project' });
    }
    
    const boq = await BOQ.findById(boqId).session(session);
    if (!boq) {
      await session.abortTransaction();
      return res.status(404).json({ message: 'BOQ not found' });
    }
    
    if (boq.status !== 'active' && boq.status !== 'approved') {
      await session.abortTransaction();
      return res.status(400).json({ message: 'Can only create billing for active or approved BOQs' });
    }
    
    const billing = new MilestoneBilling({
      project: projectId,
      boq: boqId,
      milestoneId,
      milestoneName,
      billingType: billingType || 'milestone',
      paymentSchedules: paymentSchedules || [],
      billingItems: billingItems || [],
      totalContractValue,
      retentionPercentage: retentionPercentage || 0,
      currency: currency || boq.currency || 'INR',
      paymentTerms,
      notes,
      createdBy: req.user?._id,
      auditTrail: [{
        action: 'created',
        performedBy: req.user?._id,
        timestamp: new Date(),
        notes: `Billing created for milestone: ${milestoneName}`
      }]
    });
    
    await billing.save({ session });
    await session.commitTransaction();
    
    res.status(201).json({ message: 'Milestone billing created successfully', billing });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ message: 'Error creating milestone billing', error: error.message });
  } finally {
    session.endSession();
  }
};

export const getBillingsByProject = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    const { status, approvalStatus, page = '1', limit = '50' } = req.query;
    
    const hasAccess = await hasProjectAccess(req.user?._id, projectId);
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied: You do not have permission to view billings for this project' });
    }
    
    const query: any = { project: projectId };
    if (status) query.status = status;
    if (approvalStatus) query.approvalStatus = approvalStatus;
    
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;
    
    const [billings, total] = await Promise.all([
      MilestoneBilling.find(query)
        .populate('project', 'name')
        .populate('boq', 'version overallProgress')
        .populate('createdBy', 'name email')
        .populate('approvedBy', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum),
      MilestoneBilling.countDocuments(query)
    ]);
    
    res.json({ 
      billings,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching billings', error: error.message });
  }
};

export const getBillingById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const billing = await MilestoneBilling.findById(id)
      .populate('project', 'name status budget currency')
      .populate('boq', 'version overallProgress totalPlannedAmount totalActualAmount')
      .populate('createdBy', 'name email')
      .populate('approvedBy', 'name email');
    
    if (!billing) {
      return res.status(404).json({ message: 'Billing not found' });
    }
    if (!(await ensureProjectAccess(req, res, (billing.project as any)?._id ?? billing.project))) return;
    
    res.json({ billing });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching billing', error: error.message });
  }
};

export const updateBilling = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const updates: Record<string, unknown> = {};
    for (const key of BILLING_UPDATE_FIELDS) {
      if (req.body?.[key] !== undefined) updates[key] = req.body[key];
    }
    
    const billing = await MilestoneBilling.findById(id);
    if (!billing) {
      return res.status(404).json({ message: 'Billing not found' });
    }
    
    const hasAccess = await hasProjectAccess(req.user?._id, billing.project.toString());
    if (!hasAccess) {
      return res.status(403).json({ message: 'Access denied: You do not have permission to update this billing' });
    }
    
    // Approved and invoiced billings change only through the workflow, so approval cannot be bypassed
    if (billing.status !== 'draft') {
      return res.status(400).json({ message: 'Only a draft billing can be edited' });
    }
    
    Object.assign(billing, updates);
    await billing.save();
    
    res.json({ message: 'Billing updated successfully', billing });
  } catch (error: any) {
    res.status(500).json({ message: 'Error updating billing', error: error.message });
  }
};

export const submitForApproval = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const billing = await MilestoneBilling.findById(id);
    if (!billing) {
      return res.status(404).json({ message: 'Billing not found' });
    }
    
    if (!(await ensureProjectAccess(req, res, billing.project))) return;
    
    if (billing.status !== 'draft') {
      return res.status(400).json({ message: 'Only draft billings can be submitted for approval' });
    }
    
    billing.status = 'pending-approval';
    billing.approvalStatus = 'pending';
    await billing.save();
    
    res.json({ message: 'Billing submitted for approval', billing });
  } catch (error: any) {
    res.status(500).json({ message: 'Error submitting billing', error: error.message });
  }
};

export const approveBilling = async (req: Request, res: Response) => {
  const session = await MilestoneBilling.startSession();
  session.startTransaction();
  
  try {
    const { id } = req.params;
    
    const billing = await MilestoneBilling.findById(id).session(session);
    if (!billing) {
      await session.abortTransaction();
      return res.status(404).json({ message: 'Billing not found' });
    }
    
    const hasAccess = await hasProjectAccess(req.user?._id, billing.project.toString());
    if (!hasAccess) {
      await session.abortTransaction();
      return res.status(403).json({ message: 'Access denied: You do not have permission to approve this billing' });
    }
    
    if (billing.status !== 'pending-approval') {
      await session.abortTransaction();
      return res.status(400).json({ message: 'Only pending billings can be approved' });
    }
    
    const refusal = await checkProjectApproval(req.user, billing.project, 'billing.approve', billing.createdBy);
    if (refusal) {
      await session.abortTransaction();
      return res.status(403).json({ message: refusal });
    }
    
    billing.status = 'approved';
    billing.approvalStatus = 'approved';
    billing.approvedBy = req.user?._id;
    billing.approvedDate = new Date();
    
    billing.auditTrail.push({
      action: 'approved',
      performedBy: req.user?._id,
      timestamp: new Date(),
      notes: 'Billing approved'
    });
    
    await billing.save({ session });
    await session.commitTransaction();
    
    res.json({ message: 'Billing approved successfully', billing });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ message: 'Error approving billing', error: error.message });
  } finally {
    session.endSession();
  }
};

export const rejectBilling = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { rejectionReason } = req.body;
    
    const billing = await MilestoneBilling.findById(id);
    if (!billing) {
      return res.status(404).json({ message: 'Billing not found' });
    }
    
    if (billing.status !== 'pending-approval') {
      return res.status(400).json({ message: 'Only pending billings can be rejected' });
    }

    const refusal = await checkProjectApproval(req.user, billing.project, 'billing.approve');
    if (refusal) {
      return res.status(403).json({ message: refusal });
    }
    
    billing.status = 'draft';
    billing.approvalStatus = 'rejected';
    billing.rejectionReason = rejectionReason;
    await billing.save();
    
    res.json({ message: 'Billing rejected', billing });
  } catch (error: any) {
    res.status(500).json({ message: 'Error rejecting billing', error: error.message });
  }
};

export const generateInvoice = async (req: Request, res: Response) => {
  const session = await MilestoneBilling.startSession();
  session.startTransaction();
  
  try {
    // Outside the transaction, so a retried or aborted transaction cannot cache a rolled-back account
    await ensureSystemAccounts(['RECEIVABLES', 'CONTRACT_REVENUE']);
    const { id } = req.params;
    const { invoiceDate, dueDate, prefix = 'INV' } = req.body;
    
    const billing = await MilestoneBilling.findById(id).session(session);
    if (!billing) {
      await session.abortTransaction();
      return res.status(404).json({ message: 'Billing not found' });
    }
    
    if (!(await hasProjectAccess(req.user?._id, billing.project.toString()))) {
      await session.abortTransaction();
      return res.status(403).json({ message: 'Access denied' });
    }
    
    if (billing.status !== 'approved') {
      await session.abortTransaction();
      return res.status(400).json({ message: 'Only approved billings can be invoiced' });
    }
    
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    
    const sequence = await InvoiceSequence.findOneAndUpdate(
      { prefix, year, month },
      { $inc: { currentNumber: 1 }, lastGeneratedAt: now },
      { upsert: true, new: true, session }
    );
    
    const invoiceNumber = `${prefix}-${year}${String(month).padStart(2, '0')}-${String(sequence.currentNumber).padStart(5, '0')}`;
    
    const calculatedTotal = billing.billingItems.reduce((sum, item) => sum + item.amount, 0);
    if (billing.totalBilledAmount > 0 && Math.abs(calculatedTotal - billing.totalBilledAmount) > 0.01) {
      await session.abortTransaction();
      return res.status(400).json({ 
        message: `Total billed amount mismatch: calculated ${calculatedTotal}, stored ${billing.totalBilledAmount}` 
      });
    }
    
    billing.status = 'invoiced';
    billing.invoiceNumber = invoiceNumber;
    billing.invoiceDate = invoiceDate ? new Date(invoiceDate) : now;
    billing.dueDate = dueDate ? new Date(dueDate) : new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    billing.totalBilledAmount = calculatedTotal;
    
    // The invoice raises the receivable that its payments later settle
    if (calculatedTotal > 0) {
      const entry = await postJournal({
        date: billing.invoiceDate,
        description: `Milestone invoice ${invoiceNumber}: ${billing.milestoneName}`,
        reference: invoiceNumber,
        sourceType: 'INVOICE',
        sourceId: billing._id as any,
        createdBy: req.user?._id,
        session,
        lines: [
          { account: 'RECEIVABLES', debit: calculatedTotal, project: billing.project, description: `Invoice ${invoiceNumber}` },
          { account: 'CONTRACT_REVENUE', credit: calculatedTotal, project: billing.project, description: `Invoice ${invoiceNumber}: ${billing.milestoneName}` }
        ]
      });
      billing.journalEntryId = entry._id;
    }

    billing.auditTrail.push({
      action: 'invoiced',
      performedBy: req.user?._id,
      timestamp: new Date(),
      notes: `Invoice ${invoiceNumber} generated`
    });
    
    await billing.save({ session });
    await session.commitTransaction();
    
    res.json({ message: 'Invoice generated successfully', billing });
  } catch (error: any) {
    await session.abortTransaction();
    if (error instanceof GlPostingError) {
      return res.status(error.status).json({ message: error.message });
    }
    logger.error('Milestone invoice generation failed', { message: error?.message });
    res.status(500).json({ message: 'Error generating invoice', error: error.message });
  } finally {
    session.endSession();
  }
};

export const recordPayment = async (req: Request, res: Response) => {
  const session = await MilestoneBilling.startSession();
  session.startTransaction();
  
  try {
    // Outside the transaction, so a retried or aborted transaction cannot cache a rolled-back account
    await ensureSystemAccounts(['BANK', 'CASH', 'RECEIVABLES', 'CONTRACT_REVENUE']);
    const { id } = req.params;
    const { amount, paymentReference, paymentDate, paymentMethod, bankAccount } = req.body;
    
    if (!amount || amount <= 0 || !isFinite(amount)) {
      await session.abortTransaction();
      return res.status(400).json({ message: 'Invalid payment amount' });
    }
    
    if (!paymentMethod || !['bank_transfer', 'cheque', 'cash', 'online', 'other'].includes(paymentMethod)) {
      await session.abortTransaction();
      return res.status(400).json({ message: 'Invalid payment method' });
    }
    
    const billing = await MilestoneBilling.findById(id).session(session);
    if (!billing) {
      await session.abortTransaction();
      return res.status(404).json({ message: 'Billing not found' });
    }
    
    const hasAccess = await hasProjectAccess(req.user?._id, billing.project.toString());
    if (!hasAccess) {
      await session.abortTransaction();
      return res.status(403).json({ message: 'Access denied: You do not have permission to record payment for this billing' });
    }
    
    if (billing.status !== 'invoiced') {
      await session.abortTransaction();
      return res.status(400).json({ message: 'Only invoiced billings can receive payments' });
    }
    
    const currentOutstanding = billing.totalBilledAmount - billing.totalPaidAmount;
    if (amount > currentOutstanding + 0.01) {
      await session.abortTransaction();
      return res.status(400).json({ 
        message: 'Payment amount exceeds outstanding balance',
        outstanding: currentOutstanding,
        attempted: amount
      });
    }
    
    const debitAccount = await receiptAccount(bankAccount, paymentMethod);
    if (!debitAccount) {
      await session.abortTransaction();
      return res.status(400).json({ message: 'bankAccount must be an active asset account in the chart of accounts' });
    }

    const paymentId = `PAY-${Date.now()}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    // Dr Bank (or the chosen asset account), Cr Receivables raised by the invoice. Invoices generated
    // before invoices posted a receivable have none to settle, so their receipts are recognised as revenue.
    const creditAccount = billing.journalEntryId ? 'RECEIVABLES' : 'CONTRACT_REVENUE';
    const journalEntry = await postJournal({
      date: paymentDate ? new Date(paymentDate) : new Date(),
      description: `Payment received for invoice ${billing.invoiceNumber}`,
      reference: paymentReference || billing.invoiceNumber || paymentId,
      sourceType: 'VOUCHER',
      sourceId: billing._id as any,
      createdBy: req.user?._id,
      session,
      lines: [
        { account: debitAccount, debit: amount, project: billing.project, description: `Payment received - ${paymentMethod}` },
        { account: creditAccount, credit: amount, project: billing.project, description: `Payment for ${billing.milestoneName}` }
      ]
    });
    const journalEntryId = journalEntry._id;
    
    billing.paymentRecords.push({
      paymentId,
      amount,
      paymentDate: paymentDate ? new Date(paymentDate) : new Date(),
      paymentMethod,
      paymentReference,
      bankAccount,
      reconciled: false,
      journalEntryId,
      notes: `Payment recorded via ${paymentMethod}`
    });
    
    billing.totalPaidAmount += amount;
    
    if (billing.totalPaidAmount >= billing.totalBilledAmount - 0.01) {
      billing.status = 'paid';
    }
    
    const scheduleIndex = billing.paymentSchedules.findIndex(
      schedule => schedule.status === 'invoiced'
    );
    
    if (scheduleIndex !== -1) {
      billing.paymentSchedules[scheduleIndex].status = 'paid';
      billing.paymentSchedules[scheduleIndex].paymentDate = paymentDate ? new Date(paymentDate) : new Date();
      billing.paymentSchedules[scheduleIndex].paymentReference = paymentReference;
    }
    
    billing.auditTrail.push({
      action: 'payment_recorded',
      performedBy: req.user?._id,
      timestamp: new Date(),
      notes: `Payment of ${amount} recorded - ${paymentReference}`
    });
    
    await billing.save({ session });
    await session.commitTransaction();
    
    res.json({ message: 'Payment recorded successfully', billing, paymentId });
  } catch (error: any) {
    await session.abortTransaction();
    if (error instanceof GlPostingError) {
      return res.status(error.status).json({ message: error.message });
    }
    logger.error('Milestone billing payment failed', { message: error?.message });
    res.status(500).json({ message: 'Error recording payment', error: error.message });
  } finally {
    session.endSession();
  }
};

export const addPaymentSchedule = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const scheduleData = req.body;
    
    const billing = await MilestoneBilling.findById(id);
    if (!billing) {
      return res.status(404).json({ message: 'Billing not found' });
    }
    if (!(await ensureProjectAccess(req, res, billing.project))) return;
    
    billing.paymentSchedules.push(scheduleData);
    await billing.save();
    
    res.status(201).json({ message: 'Payment schedule added successfully', billing });
  } catch (error: any) {
    res.status(500).json({ message: 'Error adding payment schedule', error: error.message });
  }
};

export const updatePaymentSchedule = async (req: Request, res: Response) => {
  try {
    const { id, scheduleId } = req.params;
    const updates: Record<string, unknown> = {};
    for (const key of SCHEDULE_UPDATE_FIELDS) {
      if (req.body?.[key] !== undefined) updates[key] = req.body[key];
    }
    // invoiced and paid are set by invoicing and payment recording, not by hand
    if (req.body?.status !== undefined) {
      if (!SCHEDULE_MANUAL_STATUSES.includes(req.body.status)) {
        return res.status(400).json({ message: `status can be set only to ${SCHEDULE_MANUAL_STATUSES.join(', ')}` });
      }
      updates.status = req.body.status;
    }

    const billing = await MilestoneBilling.findById(id);
    if (!billing) {
      return res.status(404).json({ message: 'Billing not found' });
    }
    if (!(await ensureProjectAccess(req, res, billing.project))) return;
    
    const schedule = billing.paymentSchedules.find(s => (s as any)._id?.toString() === scheduleId);
    if (!schedule) {
      return res.status(404).json({ message: 'Payment schedule not found' });
    }
    
    Object.assign(schedule, updates);
    await billing.save();
    
    res.json({ message: 'Payment schedule updated successfully', billing });
  } catch (error: any) {
    res.status(500).json({ message: 'Error updating payment schedule', error: error.message });
  }
};

export const getBillingAnalytics = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    if (!(await ensureProjectAccess(req, res, projectId))) return;
    
    const billings = await MilestoneBilling.find({ project: projectId });
    
    const analytics = {
      totalContractValue: billings.reduce((sum, b) => sum + b.totalContractValue, 0),
      totalBilled: billings.reduce((sum, b) => sum + b.totalBilledAmount, 0),
      totalPaid: billings.reduce((sum, b) => sum + b.totalPaidAmount, 0),
      totalOutstanding: billings.reduce((sum, b) => sum + b.outstandingAmount, 0),
      totalRetention: billings.reduce((sum, b) => sum + b.retentionAmount, 0),
      billingsByStatus: {
        draft: billings.filter(b => b.status === 'draft').length,
        pendingApproval: billings.filter(b => b.status === 'pending-approval').length,
        approved: billings.filter(b => b.status === 'approved').length,
        invoiced: billings.filter(b => b.status === 'invoiced').length,
        paid: billings.filter(b => b.status === 'paid').length,
        cancelled: billings.filter(b => b.status === 'cancelled').length
      }
    };
    
    res.json({ analytics });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching billing analytics', error: error.message });
  }
};

export const reconcilePayment = async (req: Request, res: Response) => {
  const session = await MilestoneBilling.startSession();
  session.startTransaction();
  
  try {
    const { id, paymentId } = req.params;
    
    const billing = await MilestoneBilling.findById(id).session(session);
    if (!billing) {
      await session.abortTransaction();
      return res.status(404).json({ message: 'Billing not found' });
    }
    
    if (!(await hasProjectAccess(req.user?._id, billing.project.toString()))) {
      await session.abortTransaction();
      return res.status(403).json({ message: 'Access denied' });
    }
    
    const payment = billing.paymentRecords.find(p => p.paymentId === paymentId);
    if (!payment) {
      await session.abortTransaction();
      return res.status(404).json({ message: 'Payment not found' });
    }
    
    if (payment.reconciled) {
      await session.abortTransaction();
      return res.status(400).json({ message: 'Payment already reconciled' });
    }
    
    payment.reconciled = true;
    payment.reconciledDate = new Date();
    
    billing.auditTrail.push({
      action: 'payment_recorded',
      performedBy: req.user?._id,
      timestamp: new Date(),
      notes: `Payment ${paymentId} reconciled`
    });
    
    await billing.save({ session });
    await session.commitTransaction();
    
    res.json({ message: 'Payment reconciled successfully', billing });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ message: 'Error reconciling payment', error: error.message });
  } finally {
    session.endSession();
  }
};

export const getAuditTrail = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { page = '1', limit = '50' } = req.query;
    
    const billing = await MilestoneBilling.findById(id)
      .populate('auditTrail.performedBy', 'name email')
      .select('auditTrail status invoiceNumber project');
    
    if (!billing) {
      return res.status(404).json({ message: 'Billing not found' });
    }
    if (!(await ensureProjectAccess(req, res, billing.project))) return;
    
    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const skip = (pageNum - 1) * limitNum;
    
    const total = billing.auditTrail.length;
    const paginatedTrail = billing.auditTrail
      .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
      .slice(skip, skip + limitNum);
    
    res.json({ 
      auditTrail: paginatedTrail,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching audit trail', error: error.message });
  }
};
