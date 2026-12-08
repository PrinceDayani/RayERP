import { Request } from 'express';
import { Types } from 'mongoose';
import WorkOrder from '../../models/WorkOrder';
import Contact from '../../models/Contact';
import Measurement from './Measurement';
import SubcontractBill, { ISubcontractBill } from './SubcontractBill';
import { generateDocumentNumber } from '../../utils/journalNumberGenerator';
import { postJournal, reverseJournal } from '../../utils/glPosting';
import { checkProjectApproval } from '../projects/permissions/permissionController';
import { hasPermission } from '../../utils/effectivePermissions';
import { logger } from '../../utils/logger';
import {
  CONTRACT_PERMISSIONS, WO_BILLABLE_STATUSES, assertProjectAccess, businessDate, conflict, ensureSystemAccounts, forbidden, handler,
  inTransaction, notFound, objectId, oneOf, optionalObjectId, pagination, paramId, percent, period, positiveNumber,
  queryEnum, requiredProject, round2, sendPage, text
} from './contractsHelpers';
import { companyStateCode, gstTypeFor, partyTaxIdentity, stateFromAddress } from './contractTaxes';
import { markMeasurementsBilled, unmarkMeasurements } from './raBillService';
import {
  PAYMENT_ACCOUNTS, SUB_APPROVAL_ACCOUNTS, SUB_OPEN_STATUSES, SubDeductions, SubGst, approvalLines, computeSubLines, computeSubTotals, parseSubDeductions,
  recordWorkOrderPayment, workOrderAdvanceOutstanding
} from './subcontractService';

const PAYMENT_METHODS = ['bank-transfer', 'cheque', 'cash', 'upi', 'other'] as const;

const USERS = [
  { path: 'createdBy', select: 'name email' },
  { path: 'submittedBy', select: 'name email' },
  { path: 'approvedBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' },
  { path: 'payments.recordedBy', select: 'name email' },
  { path: 'workOrder', select: 'woNumber title status retentionPercentage' },
  { path: 'project', select: 'name' }
];

const loadBill = async (req: Request) => {
  const bill = await SubcontractBill.findById(paramId(req, 'Subcontractor bill'));
  if (!bill) throw notFound('Subcontractor bill');
  await assertProjectAccess(req.user, bill.project);
  return bill;
};

const loadWorkOrder = async (id: unknown) => {
  const workOrder = await WorkOrder.findById(objectId(id, 'workOrder'));
  if (!workOrder) throw notFound('Work order');
  return workOrder;
};

/** Defaults for a new bill: the work order's retention, and the tax profile of its previous bill. */
const startingTerms = async (workOrder: any): Promise<{ deductions: SubDeductions; gst?: Partial<SubGst> }> => {
  const previous = await SubcontractBill.findOne({ workOrder: workOrder._id, status: { $ne: 'cancelled' } })
    .sort({ sequence: -1 }).select('deductions.deducteeType deductions.tdsPercent gst').lean();
  return {
    deductions: {
      retentionPercent: workOrder.retentionPercentage || 0,
      deducteeType: previous?.deductions?.deducteeType ?? 'other',
      tdsPercent: previous?.deductions?.tdsPercent ?? 2,
      materialRecovery: 0,
      materialRecoveryNote: undefined,
      advanceRecovery: 0,
      penalties: [],
      others: []
    },
    gst: previous?.gst
  };
};

/** GST on the subcontractor's invoice, if registered: CGST+SGST within the company's state, IGST across. */
const resolveSubGst = async (workOrder: any, body: any, current?: Partial<SubGst>): Promise<SubGst> => {
  const input = body && typeof body === 'object' ? body : {};
  const registered = input.registered === undefined ? Boolean(current?.registered) : input.registered === true;
  const rate = percent(input.rate, 'GST rate', current?.rate ?? 18);
  let subcontractorGstin = current?.subcontractorGstin;
  let subcontractorStateCode = current?.subcontractorStateCode;
  if ('subcontractorGstin' in input || 'subcontractorState' in input) {
    const identity = partyTaxIdentity(input.subcontractorGstin, input.subcontractorState, 'Subcontractor');
    subcontractorGstin = identity.gstin;
    subcontractorStateCode = identity.stateCode;
  }
  if (!subcontractorStateCode) {
    const contact = await Contact.findById(workOrder.subcontractor).select('address').lean();
    subcontractorStateCode = stateFromAddress(contact?.address);
  }
  const companyCode = await companyStateCode();
  const type = input.type
    ? oneOf(input.type, ['INTRA', 'INTER'] as const, 'GST type')
    : gstTypeFor(companyCode, subcontractorStateCode, (current?.type as any) ?? 'INTRA');
  return { registered, rate, type, companyStateCode: companyCode, subcontractorStateCode, subcontractorGstin };
};

const draftFigures = async (workOrder: any, body: any, current?: ISubcontractBill) => {
  const start = current ? { deductions: current.deductions, gst: current.gst } : await startingTerms(workOrder);
  const { from, to } = period(body.periodFrom ?? current?.periodFrom, body.periodTo ?? current?.periodTo);
  const deductions = parseSubDeductions(body.deductions, start.deductions);
  const gst = await resolveSubGst(workOrder, body.gst, start.gst);
  const computed = await computeSubLines({ workOrder, from, to, billId: current?._id as Types.ObjectId | undefined });
  const advanceOutstanding = await workOrderAdvanceOutstanding(workOrder, SUB_OPEN_STATUSES, current?._id as Types.ObjectId | undefined);
  const totals = computeSubTotals(computed.gross, deductions, gst, advanceOutstanding);
  return { from, to, deductions, gst, totals, advanceOutstanding, ...computed };
};

const invoiceFields = (body: any) => ({
  subcontractorInvoiceNumber: text(body.subcontractorInvoiceNumber, 'subcontractorInvoiceNumber', 60),
  subcontractorInvoiceDate: businessDate(body.subcontractorInvoiceDate, 'subcontractorInvoiceDate', false)
});

export const listSubBills = handler('list subcontractor bills', async (req, res) => {
  const project = await requiredProject(req);
  const { page, limit, skip } = pagination(req);
  const filter: Record<string, unknown> = { project };
  const workOrder = optionalObjectId(req.query.workOrder, 'workOrder');
  if (workOrder) filter.workOrder = workOrder;
  const status = queryEnum(req, 'status', ['draft', 'submitted', 'approved', 'paid', 'cancelled'] as const);
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    SubcontractBill.find(filter).select('-lines -measurements').sort({ createdAt: -1 }).skip(skip).limit(limit)
      .populate([{ path: 'workOrder', select: 'woNumber title' }, { path: 'createdBy', select: 'name email' }]).lean(),
    SubcontractBill.countDocuments(filter)
  ]);
  sendPage(res, items, total, page, limit);
});

export const getSubBill = handler('load the subcontractor bill', async (req, res) => {
  const bill = await loadBill(req);
  const workOrder = await WorkOrder.findById(bill.workOrder).select('payments').lean();
  const advanceOutstanding = workOrder
    ? await workOrderAdvanceOutstanding(workOrder, SUB_OPEN_STATUSES, bill._id as Types.ObjectId)
    : 0;
  await bill.populate(USERS);
  res.json({ success: true, data: { ...bill.toObject(), advanceOutstanding } });
});

export const previewSubBill = handler('preview the subcontractor bill', async (req, res) => {
  const body = req.body || {};
  const workOrder = await loadWorkOrder(body.workOrder);
  await assertProjectAccess(req.user, workOrder.project);
  const figures = await draftFigures(workOrder, body);
  res.json({
    success: true,
    data: {
      periodFrom: figures.from,
      periodTo: figures.to,
      lines: figures.lines,
      measurementCount: figures.measurementIds.length,
      deductions: figures.deductions,
      gst: figures.gst,
      totals: figures.totals,
      advanceOutstanding: figures.advanceOutstanding,
      warnings: figures.warnings
    }
  });
});

export const createSubBill = handler('create the subcontractor bill', async (req, res) => {
  const body = req.body || {};
  const workOrder = await loadWorkOrder(body.workOrder);
  await assertProjectAccess(req.user, workOrder.project);
  if (!WO_BILLABLE_STATUSES.includes(workOrder.status)) throw conflict('Bills can be raised only on an approved, issued or running work order');
  if (await SubcontractBill.exists({ workOrder: workOrder._id, status: 'draft' })) {
    throw conflict('This work order already has a draft bill; finish or delete it first');
  }
  const figures = await draftFigures(workOrder, body);
  const last = await SubcontractBill.findOne({ workOrder: workOrder._id }).sort({ sequence: -1 }).select('sequence').lean();
  const bill = await SubcontractBill.create({
    project: workOrder.project,
    workOrder: workOrder._id,
    subcontractor: workOrder.subcontractor,
    subcontractorName: workOrder.subcontractorName,
    sequence: (last?.sequence || 0) + 1,
    ...invoiceFields(body),
    periodFrom: figures.from,
    periodTo: figures.to,
    billDate: businessDate(body.billDate, 'billDate', false) ?? new Date(),
    status: 'draft',
    lines: figures.lines,
    measurements: figures.measurementIds,
    deductions: figures.deductions,
    gst: figures.gst,
    totals: figures.totals,
    remarks: text(body.remarks, 'remarks', 1000),
    createdBy: req.user._id
  });
  logger.info('Subcontractor bill drafted', { billId: String(bill._id), workOrder: String(workOrder._id) });
  res.status(201).json({ success: true, data: { ...bill.toObject(), warnings: figures.warnings } });
});

export const updateSubBill = handler('update the subcontractor bill', async (req, res) => {
  const bill = await loadBill(req);
  if (bill.status !== 'draft') throw conflict('Only a draft bill can be edited');
  const body = req.body || {};
  const workOrder = await loadWorkOrder(bill.workOrder);
  const figures = await draftFigures(workOrder, body, bill);
  bill.set({
    periodFrom: figures.from,
    periodTo: figures.to,
    lines: figures.lines,
    measurements: figures.measurementIds,
    deductions: figures.deductions,
    gst: figures.gst,
    totals: figures.totals
  });
  if (body.subcontractorInvoiceNumber !== undefined || body.subcontractorInvoiceDate !== undefined) bill.set(invoiceFields(body));
  if (body.billDate !== undefined) bill.billDate = businessDate(body.billDate, 'billDate')!;
  if (body.remarks !== undefined) bill.remarks = text(body.remarks, 'remarks', 1000);
  await bill.save();
  res.json({ success: true, data: { ...bill.toObject(), warnings: figures.warnings } });
});

export const deleteSubBill = handler('delete the subcontractor bill', async (req, res) => {
  const bill = await loadBill(req);
  const deleted = await SubcontractBill.deleteOne({ _id: bill._id, status: 'draft' });
  if (!deleted.deletedCount) throw conflict('Only a draft bill can be deleted');
  res.json({ success: true, message: 'Draft bill deleted' });
});

export const submitSubBill = handler('submit the subcontractor bill', async (req, res) => {
  const current = await loadBill(req);
  const bill = await inTransaction(async session => {
    const doc = await SubcontractBill.findById(current._id).session(session);
    if (!doc || doc.status !== 'draft') throw conflict('Only a draft bill can be submitted');
    const workOrder = await WorkOrder.findById(doc.workOrder).session(session);
    if (!workOrder || !WO_BILLABLE_STATUSES.includes(workOrder.status)) throw conflict('The work order is no longer open for billing');
    if (doc.gst.registered && !doc.gst.subcontractorGstin) throw conflict("Enter the subcontractor's GSTIN to claim input GST, or mark them unregistered");
    const computed = await computeSubLines({ workOrder, from: doc.periodFrom, to: doc.periodTo, billId: doc._id as Types.ObjectId, session });
    if (!(computed.gross > 0)) throw conflict('There are no verified, unbilled measurements in this period');
    const outstanding = await workOrderAdvanceOutstanding(workOrder, SUB_OPEN_STATUSES, doc._id as Types.ObjectId, session);
    doc.lines = computed.lines;
    doc.measurements = computed.measurementIds;
    doc.totals = computeSubTotals(computed.gross, doc.deductions, doc.gst, outstanding);
    if (!doc.billNumber) doc.billNumber = await generateDocumentNumber('SRB', session);
    doc.status = 'submitted';
    doc.submittedBy = req.user._id;
    doc.submittedAt = new Date();
    doc.returnReason = undefined;
    await markMeasurementsBilled('subcontractBill', doc._id as Types.ObjectId, computed.measurementIds, session);
    await doc.save({ session });
    return doc;
  });
  logger.info('Subcontractor bill submitted', { billId: String(bill._id), billNumber: bill.billNumber, gross: bill.totals.gross });
  res.json({ success: true, data: bill });
});

/** Refuses when a later bill of the work order counts this one's quantities as previously billed. */
const assertLatestBill = async (doc: ISubcontractBill, session: any, action: string) => {
  const later = await SubcontractBill.exists({
    workOrder: doc.workOrder, sequence: { $gt: doc.sequence }, status: { $in: SUB_OPEN_STATUSES }
  }).session(session);
  if (later) throw conflict(`A later bill on this work order includes this one's quantities as previously billed; ${action} that bill first`);
};

export const returnSubBill = handler('return the subcontractor bill', async (req, res) => {
  const current = await loadBill(req);
  const reason = text(req.body?.reason, 'reason', 500, true);
  const refusal = await checkProjectApproval(req.user, current.project, CONTRACT_PERMISSIONS.SUB_APPROVE);
  if (refusal) throw forbidden(refusal);
  const bill = await inTransaction(async session => {
    const doc = await SubcontractBill.findById(current._id).session(session);
    if (!doc || doc.status !== 'submitted') throw conflict('Only a submitted bill can be returned');
    await assertLatestBill(doc, session, 'return');
    if (await SubcontractBill.exists({ workOrder: doc.workOrder, status: 'draft' }).session(session)) {
      throw conflict('This work order already has another draft bill; finish or delete it first');
    }
    await unmarkMeasurements('subcontractBill', doc._id as Types.ObjectId, session);
    doc.status = 'draft';
    doc.returnReason = reason;
    await doc.save({ session });
    return doc;
  });
  res.json({ success: true, data: bill });
});

/** Approves a submitted bill and posts it: cost and input GST against payable, retention, TDS and recoveries. */
export const approveSubBill = handler('approve the subcontractor bill', async (req, res) => {
  const current = await loadBill(req);
  const refusal = await checkProjectApproval(req.user, current.project, CONTRACT_PERMISSIONS.SUB_APPROVE, current.submittedBy);
  if (refusal) throw forbidden(refusal);
  await ensureSystemAccounts(SUB_APPROVAL_ACCOUNTS);
  const bill = await inTransaction(async session => {
    const doc = await SubcontractBill.findById(current._id).session(session);
    if (!doc || doc.status !== 'submitted') throw conflict('Only a submitted bill can be approved');
    const workOrder = await WorkOrder.findById(doc.workOrder).session(session);
    if (!workOrder || workOrder.status === 'cancelled') throw conflict('The work order is cancelled');
    // Recoveries are capped again against bills already approved, in case another took the advance meanwhile
    const outstanding = await workOrderAdvanceOutstanding(workOrder, ['approved', 'paid'], doc._id as Types.ObjectId, session);
    const totals = computeSubTotals(doc.totals.gross, doc.deductions, doc.gst, outstanding);
    doc.totals = totals;
    doc.approvedBy = req.user._id;
    doc.approvedAt = new Date();
    const entry = await postJournal({
      date: doc.billDate,
      description: `Subcontractor bill ${doc.billNumber} of ${doc.subcontractorName} (${workOrder.woNumber}) approved`,
      reference: doc.billNumber!,
      sourceType: 'INVOICE',
      sourceId: doc._id as Types.ObjectId,
      createdBy: req.user._id,
      session,
      lines: approvalLines(doc, totals)
    });
    doc.journalEntry = entry._id;
    doc.status = totals.netPayable > 0 ? 'approved' : 'paid';
    await doc.save({ session });
    return doc;
  });
  logger.info('Subcontractor bill approved', { billId: String(bill._id), gross: bill.totals.gross, journalEntry: String(bill.journalEntry) });
  res.json({ success: true, data: bill });
});

export const paySubBill = handler('record the payment', async (req, res) => {
  const current = await loadBill(req);
  const body = req.body || {};
  const amount = round2(positiveNumber(body.amount, 'amount'));
  const date = businessDate(body.date, 'date', false) ?? new Date();
  const method = body.method === undefined ? 'bank-transfer' : oneOf(body.method, PAYMENT_METHODS, 'method');
  const reference = text(body.reference, 'reference', 100);
  const notes = text(body.notes, 'notes', 500);
  await ensureSystemAccounts(PAYMENT_ACCOUNTS);
  const bill = await inTransaction(async session => {
    const doc = await SubcontractBill.findById(current._id).session(session);
    if (!doc) throw notFound('Subcontractor bill');
    const workOrder = await WorkOrder.findById(doc.workOrder).session(session);
    if (!workOrder) throw notFound('Work order');
    await recordWorkOrderPayment(workOrder, { amount, date, method, reference, notes, kind: 'bill', bill: doc }, req.user._id, session);
    return doc;
  });
  logger.info('Subcontractor bill payment recorded', { billId: String(bill._id), amount });
  res.json({ success: true, data: bill });
});

export const cancelSubBill = handler('cancel the subcontractor bill', async (req, res) => {
  const current = await loadBill(req);
  const reason = text(req.body?.reason, 'reason', 300, true)!;
  if (current.status === 'approved' && !(await hasPermission(req.user, CONTRACT_PERMISSIONS.SUB_APPROVE))) {
    throw forbidden('Cancelling an approved bill requires the subcontract.approve permission');
  }
  const bill = await inTransaction(async session => {
    const doc = await SubcontractBill.findById(current._id).session(session);
    if (!doc || !['submitted', 'approved'].includes(doc.status)) {
      throw conflict('Only a submitted or approved bill can be cancelled; delete a draft instead');
    }
    if ((doc.paidAmount || 0) > 0) throw conflict('Payments are recorded against this bill; it cannot be cancelled');
    await assertLatestBill(doc, session, 'cancel');
    if (doc.journalEntry) {
      const reversal = await reverseJournal(doc.journalEntry, req.user._id, `Subcontractor bill ${doc.billNumber} cancelled: ${reason}`, session);
      doc.reversalJournalEntry = reversal._id;
    }
    await unmarkMeasurements('subcontractBill', doc._id as Types.ObjectId, session);
    doc.status = 'cancelled';
    doc.cancelledBy = req.user._id;
    doc.cancelledAt = new Date();
    doc.cancelReason = reason;
    await doc.save({ session });
    return doc;
  });
  logger.info('Subcontractor bill cancelled', { billId: String(bill._id), by: String(req.user._id) });
  res.json({ success: true, data: bill });
});

export const subBillAnnexure = handler('load the measurement annexure', async (req, res) => {
  const bill = await loadBill(req);
  const filter = bill.status === 'draft' ? { _id: { $in: bill.measurements } } : { subcontractBill: bill._id };
  const items = await Measurement.find(filter)
    .select('mbNumber woItemId itemDescription date location description dimensions directQuantity quantity unit measuredBy checkedBy')
    .sort({ itemDescription: 1, date: 1 })
    .populate([{ path: 'measuredBy', select: 'name' }, { path: 'checkedBy', select: 'name' }])
    .limit(2000)
    .lean();
  res.json({ success: true, data: items });
});
