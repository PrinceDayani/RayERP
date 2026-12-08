import { Request } from 'express';
import { Types } from 'mongoose';
import RABill, { IRABill } from './RABill';
import Measurement from './Measurement';
import { generateDocumentNumber } from '../../utils/journalNumberGenerator';
import { postJournal, reverseJournal } from '../../utils/glPosting';
import { checkProjectApproval } from '../projects/permissions/permissionController';
import { hasPermission } from '../../utils/effectivePermissions';
import { logger } from '../../utils/logger';
import {
  CONTRACT_PERMISSIONS, assertProjectAccess, badRequest, businessDate, conflict, ensureSystemAccounts, forbidden, handler, inTransaction,
  notFound, objectId, pagination, paramId, period, positiveNumber, queryEnum, requiredProject, round2, sendPage, text
} from './contractsHelpers';
import {
  RA_CERTIFICATION_ACCOUNTS, RA_OPEN_STATUSES, certificationLines, certifyLines, clientAdvanceOutstanding, computeRaLines, computeRaTotals,
  defaultRaDeductions, loadContractTerms, markMeasurementsBilled, nextRaSequence, parseRaDeductions, resolveBillBoq,
  resolveRaGst, unmarkMeasurements
} from './raBillService';

const USERS = [
  { path: 'createdBy', select: 'name email' },
  { path: 'submittedBy', select: 'name email' },
  { path: 'certifiedBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' },
  { path: 'receipts.recordedBy', select: 'name email' },
  { path: 'boq', select: 'version status currency' },
  { path: 'project', select: 'name' }
];

const loadBill = async (req: Request) => {
  const bill = await RABill.findById(paramId(req, 'RA bill'));
  if (!bill) throw notFound('RA bill');
  await assertProjectAccess(req.user, bill.project);
  return bill;
};

/** Lines, deductions, GST and totals of a draft from the request, against what the bill holds now. */
const draftFigures = async (
  project: Types.ObjectId,
  body: any,
  current: { boq?: unknown; periodFrom?: Date; periodTo?: Date; deductions?: any; gst?: any; _id?: Types.ObjectId } = {}
) => {
  const terms = await loadContractTerms(project);
  const boq = await resolveBillBoq(project, body.boq ?? current.boq);
  const { from, to } = period(body.periodFrom ?? current.periodFrom, body.periodTo ?? current.periodTo);
  const deductions = parseRaDeductions(body.deductions, current.deductions ?? defaultRaDeductions(terms));
  const gst = await resolveRaGst(project, body.gst, current.gst, terms);
  const computed = await computeRaLines({ project, boq, from, to, billId: current._id });
  const advanceOutstanding = await clientAdvanceOutstanding(project, RA_OPEN_STATUSES, current._id);
  const claimed = computeRaTotals(computed.gross, deductions, gst, advanceOutstanding);
  return { boq, from, to, deductions, gst, claimed, advanceOutstanding, ...computed };
};

export const listRaBills = handler('list RA bills', async (req, res) => {
  const project = await requiredProject(req);
  const { page, limit, skip } = pagination(req);
  const filter: Record<string, unknown> = { project };
  const status = queryEnum(req, 'status', ['draft', 'submitted', 'certified', 'paid', 'cancelled'] as const);
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    RABill.find(filter).select('-lines -measurements').sort({ raSequence: -1 }).skip(skip).limit(limit)
      .populate([{ path: 'createdBy', select: 'name email' }, { path: 'boq', select: 'version' }]).lean(),
    RABill.countDocuments(filter)
  ]);
  sendPage(res, items, total, page, limit);
});

export const getRaBill = handler('load the RA bill', async (req, res) => {
  const bill = await loadBill(req);
  await bill.populate(USERS);
  const advanceOutstanding = await clientAdvanceOutstanding(bill.project as Types.ObjectId, RA_OPEN_STATUSES, bill._id as Types.ObjectId);
  res.json({ success: true, data: { ...bill.toObject(), advanceOutstanding } });
});

/** What a bill for the period would hold, without saving it. */
export const previewRaBill = handler('preview the RA bill', async (req, res) => {
  const body = req.body || {};
  const project = objectId(body.project, 'project');
  await assertProjectAccess(req.user, project);
  const figures = await draftFigures(project, body);
  res.json({
    success: true,
    data: {
      boq: { _id: figures.boq._id, version: figures.boq.version, status: figures.boq.status },
      periodFrom: figures.from,
      periodTo: figures.to,
      lines: figures.lines,
      measurementCount: figures.measurementIds.length,
      deductions: figures.deductions,
      gst: figures.gst,
      claimed: figures.claimed,
      advanceOutstanding: figures.advanceOutstanding,
      warnings: figures.warnings
    }
  });
});

export const createRaBill = handler('create the RA bill', async (req, res) => {
  const body = req.body || {};
  const project = objectId(body.project, 'project');
  await assertProjectAccess(req.user, project);
  if (await RABill.exists({ project, status: 'draft' })) throw conflict('This project already has a draft RA bill; finish or delete it first');
  const figures = await draftFigures(project, body);
  const raSequence = await nextRaSequence(project);
  const bill = await RABill.create({
    project,
    boq: figures.boq._id,
    raSequence,
    raNumber: `RA-${raSequence}`,
    periodFrom: figures.from,
    periodTo: figures.to,
    billDate: businessDate(body.billDate, 'billDate', false) ?? new Date(),
    status: 'draft',
    lines: figures.lines,
    measurements: figures.measurementIds,
    deductions: figures.deductions,
    gst: figures.gst,
    claimed: figures.claimed,
    remarks: text(body.remarks, 'remarks', 1000),
    createdBy: req.user._id
  });
  logger.info('RA bill drafted', { raBillId: String(bill._id), project: String(project), raNumber: bill.raNumber });
  res.status(201).json({ success: true, data: { ...bill.toObject(), warnings: figures.warnings } });
});

/** Edits a draft and recomputes it from the measurements verified so far. */
export const updateRaBill = handler('update the RA bill', async (req, res) => {
  const bill = await loadBill(req);
  if (bill.status !== 'draft') throw conflict('Only a draft RA bill can be edited');
  const body = req.body || {};
  const figures = await draftFigures(bill.project as Types.ObjectId, body, bill);
  bill.set({
    boq: figures.boq._id,
    periodFrom: figures.from,
    periodTo: figures.to,
    lines: figures.lines,
    measurements: figures.measurementIds,
    deductions: figures.deductions,
    gst: figures.gst,
    claimed: figures.claimed
  });
  if (body.billDate !== undefined) bill.billDate = businessDate(body.billDate, 'billDate')!;
  if (body.remarks !== undefined) bill.remarks = text(body.remarks, 'remarks', 1000);
  await bill.save();
  res.json({ success: true, data: { ...bill.toObject(), warnings: figures.warnings } });
});

export const deleteRaBill = handler('delete the RA bill', async (req, res) => {
  const bill = await loadBill(req);
  const deleted = await RABill.deleteOne({ _id: bill._id, status: 'draft' });
  if (!deleted.deletedCount) throw conflict('Only a draft RA bill can be deleted');
  res.json({ success: true, message: 'Draft RA bill deleted' });
});

/** Recomputes the draft, numbers it and marks its measurements billed, in one transaction. */
export const submitRaBill = handler('submit the RA bill', async (req, res) => {
  const current = await loadBill(req);
  const bill = await inTransaction(async session => {
    const doc = await RABill.findById(current._id).session(session);
    if (!doc || doc.status !== 'draft') throw conflict('Only a draft RA bill can be submitted');
    const boq = await resolveBillBoq(doc.project as Types.ObjectId, doc.boq, session);
    const computed = await computeRaLines({ project: doc.project as Types.ObjectId, boq, from: doc.periodFrom, to: doc.periodTo, billId: doc._id as Types.ObjectId, session });
    if (!(computed.gross > 0)) throw conflict('There are no verified, unbilled measurements in this period');
    const outstanding = await clientAdvanceOutstanding(doc.project as Types.ObjectId, RA_OPEN_STATUSES, doc._id as Types.ObjectId, session);
    doc.lines = computed.lines;
    doc.measurements = computed.measurementIds;
    doc.claimed = computeRaTotals(computed.gross, doc.deductions, doc.gst, outstanding);
    if (!doc.billNumber) doc.billNumber = await generateDocumentNumber('RAB', session);
    doc.status = 'submitted';
    doc.submittedBy = req.user._id;
    doc.submittedAt = new Date();
    doc.returnReason = undefined;
    await markMeasurementsBilled('raBill', doc._id as Types.ObjectId, computed.measurementIds, session);
    await doc.save({ session });
    return doc;
  });
  logger.info('RA bill submitted', { raBillId: String(bill._id), billNumber: bill.billNumber, gross: bill.claimed.gross });
  res.json({ success: true, data: bill });
});

/** Refuses when a later bill of the project counts this one's quantities as previously billed. */
const assertLatestBill = async (doc: IRABill, session: any, action: string) => {
  const later = await RABill.exists({
    project: doc.project, raSequence: { $gt: doc.raSequence }, status: { $in: RA_OPEN_STATUSES }
  }).session(session);
  if (later) throw conflict(`A later RA bill includes this one's quantities as previously billed; ${action} that bill first`);
};

/** Sends a submitted bill back to draft for correction and frees its measurements. */
export const returnRaBill = handler('return the RA bill', async (req, res) => {
  const current = await loadBill(req);
  const reason = text(req.body?.reason, 'reason', 500, true);
  const refusal = await checkProjectApproval(req.user, current.project, CONTRACT_PERMISSIONS.RA_APPROVE);
  if (refusal) throw forbidden(refusal);
  const bill = await inTransaction(async session => {
    const doc = await RABill.findById(current._id).session(session);
    if (!doc || doc.status !== 'submitted') throw conflict('Only a submitted RA bill can be returned');
    await assertLatestBill(doc, session, 'return');
    if (await RABill.exists({ project: doc.project, status: 'draft' }).session(session)) {
      throw conflict('This project already has another draft RA bill; finish or delete it first');
    }
    await unmarkMeasurements('raBill', doc._id as Types.ObjectId, session);
    doc.status = 'draft';
    doc.returnReason = reason;
    await doc.save({ session });
    return doc;
  });
  res.json({ success: true, data: bill });
});

/**
 * Records the client's certification (certified quantities may be lower than claimed) and posts
 * the bill to the ledger.
 */
export const certifyRaBill = handler('certify the RA bill', async (req, res) => {
  const current = await loadBill(req);
  const refusal = await checkProjectApproval(req.user, current.project, CONTRACT_PERMISSIONS.RA_APPROVE, current.submittedBy);
  if (refusal) throw forbidden(refusal);
  const body = req.body || {};
  const certifiedDate = businessDate(body.certifiedDate, 'certifiedDate', false) ?? new Date();
  const certificateReference = text(body.certificateReference, 'certificateReference', 100);
  const remarks = text(body.remarks, 'remarks', 500);
  await ensureSystemAccounts(RA_CERTIFICATION_ACCOUNTS);

  const bill = await inTransaction(async session => {
    const doc = await RABill.findById(current._id).session(session);
    if (!doc || doc.status !== 'submitted') throw conflict('Only a submitted RA bill can be certified');
    const certified = certifyLines(doc, body.lines);
    if (!(certified.gross > 0)) throw badRequest('The certified value must be above 0; return or cancel the bill instead');
    const outstanding = await clientAdvanceOutstanding(doc.project as Types.ObjectId, ['certified', 'paid'], doc._id as Types.ObjectId, session);
    const totals = computeRaTotals(certified.gross, doc.deductions, doc.gst, outstanding);
    doc.lines = certified.lines;
    doc.certified = totals;
    doc.certifiedDate = certifiedDate;
    doc.certificateReference = certificateReference;
    doc.certificationRemarks = remarks;
    doc.certifiedBy = req.user._id;
    const entry = await postJournal({
      date: certifiedDate,
      description: `Client RA bill ${doc.raNumber} (${doc.billNumber}) certified`,
      reference: doc.billNumber || doc.raNumber,
      sourceType: 'INVOICE',
      sourceId: doc._id as Types.ObjectId,
      createdBy: req.user._id,
      session,
      lines: certificationLines(doc, totals)
    });
    doc.journalEntry = entry._id;
    doc.status = totals.netReceivable > 0 ? 'certified' : 'paid';
    await doc.save({ session });
    return doc;
  });
  logger.info('RA bill certified', { raBillId: String(bill._id), certifiedGross: bill.certified?.gross, journalEntry: String(bill.journalEntry) });
  res.json({ success: true, data: bill });
});

/** Money received against a certified bill: Dr Bank, Cr Receivables. */
export const recordRaReceipt = handler('record the receipt', async (req, res) => {
  const current = await loadBill(req);
  const body = req.body || {};
  const amount = round2(positiveNumber(body.amount, 'amount'));
  const date = businessDate(body.date, 'date', false) ?? new Date();
  const bankReference = text(body.bankReference, 'bankReference', 100);
  await ensureSystemAccounts(['BANK', 'RECEIVABLES']);

  const bill = await inTransaction(async session => {
    const doc = await RABill.findById(current._id).session(session);
    if (!doc || doc.status !== 'certified') throw conflict('Receipts can be recorded only against a certified bill');
    const due = round2((doc.certified?.netReceivable || 0) - (doc.receivedAmount || 0));
    if (amount > due + 0.005) throw badRequest(`The amount exceeds the ${due} still receivable on this bill`);
    const ref = doc.billNumber || doc.raNumber;
    const entry = await postJournal({
      date,
      description: `Receipt against client RA bill ${doc.raNumber} (${ref})`,
      reference: bankReference || ref,
      sourceType: 'VOUCHER',
      sourceId: doc._id as Types.ObjectId,
      createdBy: req.user._id,
      session,
      lines: [
        { account: 'BANK', debit: amount, project: doc.project, description: `Receipt ${ref}` },
        { account: 'RECEIVABLES', credit: amount, project: doc.project, description: `Receipt ${ref}` }
      ]
    });
    doc.receipts.push({ date, amount, bankReference, journalEntry: entry._id, recordedBy: req.user._id, recordedAt: new Date() });
    doc.receivedAmount = round2((doc.receivedAmount || 0) + amount);
    if (doc.receivedAmount >= (doc.certified?.netReceivable || 0) - 0.005) doc.status = 'paid';
    await doc.save({ session });
    return doc;
  });
  logger.info('RA bill receipt recorded', { raBillId: String(bill._id), amount });
  res.json({ success: true, data: bill });
});

/** Cancels a submitted or certified bill: reverses its journal and frees its measurements. */
export const cancelRaBill = handler('cancel the RA bill', async (req, res) => {
  const current = await loadBill(req);
  const reason = text(req.body?.reason, 'reason', 300, true)!;
  if (current.status === 'certified' && !(await hasPermission(req.user, CONTRACT_PERMISSIONS.RA_APPROVE))) {
    throw forbidden('Cancelling a certified bill requires the rabills.approve permission');
  }
  const bill = await inTransaction(async session => {
    const doc = await RABill.findById(current._id).session(session);
    if (!doc || !['submitted', 'certified'].includes(doc.status)) {
      throw conflict('Only a submitted or certified bill can be cancelled; delete a draft instead');
    }
    if ((doc.receivedAmount || 0) > 0) throw conflict('Receipts are recorded against this bill; it cannot be cancelled');
    await assertLatestBill(doc, session, 'cancel');
    if (doc.journalEntry) {
      const reversal = await reverseJournal(doc.journalEntry, req.user._id, `RA bill ${doc.raNumber} cancelled: ${reason}`, session);
      doc.reversalJournalEntry = reversal._id;
    }
    await unmarkMeasurements('raBill', doc._id as Types.ObjectId, session);
    doc.status = 'cancelled';
    doc.cancelledBy = req.user._id;
    doc.cancelledAt = new Date();
    doc.cancelReason = reason;
    await doc.save({ session });
    return doc;
  });
  logger.info('RA bill cancelled', { raBillId: String(bill._id), by: String(req.user._id) });
  res.json({ success: true, data: bill });
});

/** Measurement detail behind a bill, for the printed annexure. Drafts show what they would bill now. */
export const raBillAnnexure = handler('load the measurement annexure', async (req, res) => {
  const bill: IRABill = await loadBill(req);
  const filter = bill.status === 'draft' ? { _id: { $in: bill.measurements } } : { raBill: bill._id };
  const items = await Measurement.find(filter)
    .select('mbNumber boqItemId itemCode itemDescription date location description dimensions directQuantity quantity unit measuredBy checkedBy')
    .sort({ itemCode: 1, date: 1 })
    .populate([{ path: 'measuredBy', select: 'name' }, { path: 'checkedBy', select: 'name' }])
    .limit(2000)
    .lean();
  res.json({ success: true, data: items });
});
