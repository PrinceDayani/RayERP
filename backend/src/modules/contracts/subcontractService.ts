import { ClientSession, Types } from 'mongoose';
import { IWorkOrder, WorkOrderPaymentKind } from '../../models/WorkOrder';
import { PostingLine, SystemAccountKey, postJournal } from '../../utils/glPosting';
import Measurement from './Measurement';
import SubcontractBill, { DeducteeType, ISubcontractBill, ISubcontractBillLine, ISubcontractBillTotals } from './SubcontractBill';
import { GstType, splitGst } from './contractTaxes';
import { badRequest, cashAccount, conflict, deductionLines, numberOr, oneOf, percent, round2, round3, text } from './contractsHelpers';

/** Bills whose quantities count as billed and whose recoveries count against the advance. */
export const SUB_OPEN_STATUSES = ['submitted', 'approved', 'paid'];

/** TDS u/s 194C: 1% for an individual or HUF, 2% for anyone else. */
export const tdsRateFor = (type: DeducteeType) => (type === 'individual_huf' ? 1 : 2);

export type SubDeductions = ISubcontractBill['deductions'];
export type SubGst = ISubcontractBill['gst'];

export const parseSubDeductions = (body: any, base: SubDeductions): SubDeductions => {
  const input = body && typeof body === 'object' ? body : {};
  const deducteeType = input.deducteeType === undefined
    ? base.deducteeType
    : oneOf(input.deducteeType, ['individual_huf', 'other'] as const, 'deducteeType');
  const tdsFallback = input.deducteeType !== undefined && input.deducteeType !== base.deducteeType ? tdsRateFor(deducteeType) : base.tdsPercent;
  return {
    retentionPercent: percent(input.retentionPercent, 'retentionPercent', base.retentionPercent),
    deducteeType,
    tdsPercent: percent(input.tdsPercent, 'tdsPercent', tdsFallback),
    materialRecovery: round2(numberOr(input.materialRecovery, 'materialRecovery', base.materialRecovery)),
    materialRecoveryNote: input.materialRecoveryNote === undefined ? base.materialRecoveryNote : text(input.materialRecoveryNote, 'materialRecoveryNote', 300),
    advanceRecovery: round2(numberOr(input.advanceRecovery, 'advanceRecovery', base.advanceRecovery)),
    penalties: input.penalties === undefined ? base.penalties : deductionLines(input.penalties, 'penalties'),
    others: input.others === undefined ? base.others : deductionLines(input.others, 'others')
  };
};

/** Advances paid on the work order less recoveries on its bills in `statuses`. */
export const workOrderAdvanceOutstanding = async (
  workOrder: { _id: unknown; payments?: { kind?: WorkOrderPaymentKind; amount: number }[] },
  statuses: string[],
  excludeBill?: Types.ObjectId,
  session?: ClientSession
): Promise<number> => {
  const paid = (workOrder.payments || []).filter(p => p.kind === 'advance').reduce((sum, p) => sum + p.amount, 0);
  const filter: Record<string, unknown> = { workOrder: workOrder._id, status: { $in: statuses } };
  if (excludeBill) filter._id = { $ne: excludeBill };
  const bills = await SubcontractBill.find(filter).select('totals.advanceRecovery').session(session ?? null).lean();
  const recovered = bills.reduce((sum, bill) => sum + (bill.totals?.advanceRecovery || 0), 0);
  return round2(Math.max(0, paid - recovered));
};

/**
 * Lines of a subcontractor bill: per work-order item, quantity billed on earlier open bills
 * (previous), verified unbilled subcontract measurements dated in the period (this), and the
 * cumulative, at the work-order rate.
 */
export const computeSubLines = async (input: {
  workOrder: IWorkOrder | any;
  from: Date;
  to: Date;
  billId?: Types.ObjectId;
  session?: ClientSession;
}) => {
  const { workOrder, from, to, billId, session } = input;
  const measurements = await Measurement.find({
    workOrder: workOrder._id, scope: 'subcontract', status: 'verified', subcontractBill: null, date: { $gte: from, $lte: to }
  }).select('_id woItemId quantity').session(session ?? null).lean();
  const previousFilter: Record<string, unknown> = { workOrder: workOrder._id, status: { $in: SUB_OPEN_STATUSES } };
  if (billId) previousFilter._id = { $ne: billId };
  const previousBills = await SubcontractBill.find(previousFilter).select('lines.woItemId lines.thisQty').session(session ?? null).lean();

  const thisQty = new Map<string, number>();
  measurements.forEach(m => thisQty.set(String(m.woItemId), (thisQty.get(String(m.woItemId)) || 0) + m.quantity));
  const previousQty = new Map<string, number>();
  previousBills.forEach(bill => bill.lines.forEach(line =>
    previousQty.set(String(line.woItemId), (previousQty.get(String(line.woItemId)) || 0) + line.thisQty)));

  const lines: ISubcontractBillLine[] = [];
  const warnings: string[] = [];
  const known = new Set<string>();
  for (const item of (workOrder.items || []) as any[]) {
    const key = String(item._id);
    known.add(key);
    const current = round3(thisQty.get(key) || 0);
    const previous = round3(previousQty.get(key) || 0);
    if (!current && !previous) continue;
    const cumulative = round3(current + previous);
    const rate = Number(item.unitRate) || 0;
    lines.push({
      woItemId: item._id,
      boqItemId: item.boqItemId,
      description: item.description,
      unit: item.unit,
      rate,
      contractQty: Number(item.quantity) || 0,
      previousQty: previous,
      thisQty: current,
      cumulativeQty: cumulative,
      previousAmount: round2(previous * rate),
      thisAmount: round2(current * rate),
      cumulativeAmount: round2(cumulative * rate)
    });
    if (cumulative > (Number(item.quantity) || 0) + 1e-9) {
      warnings.push(`${item.description}: cumulative quantity ${cumulative} ${item.unit} exceeds the work-order quantity ${item.quantity}`);
    }
  }
  const usable = measurements.filter(m => known.has(String(m.woItemId)));
  if (usable.length < measurements.length) warnings.push('Some measurements refer to items no longer on this work order and were left out');
  const gross = round2(lines.reduce((sum, line) => sum + line.thisAmount, 0));
  return { lines, measurementIds: usable.map(m => m._id as Types.ObjectId), gross, warnings };
};

/** Deductions, input GST and net payable on a gross value. Advance recovery is capped at what is outstanding. */
export const computeSubTotals = (gross: number, d: SubDeductions, gst: SubGst, advanceOutstanding: number): ISubcontractBillTotals => {
  const retention = round2((gross * d.retentionPercent) / 100);
  const tds = round2((gross * d.tdsPercent) / 100);
  const materialRecovery = round2(d.materialRecovery || 0);
  const advanceRecovery = round2(Math.max(0, Math.min(d.advanceRecovery || 0, advanceOutstanding, gross)));
  const penalties = round2((d.penalties || []).reduce((sum, row) => sum + (row.amount || 0), 0));
  const otherDeductions = round2((d.others || []).reduce((sum, row) => sum + (row.amount || 0), 0));
  const tax = gst.registered ? splitGst(gross, gst.rate, gst.type as GstType) : { cgst: 0, sgst: 0, igst: 0, total: 0 };
  const totalDeductions = round2(retention + tds + materialRecovery + advanceRecovery + penalties + otherDeductions);
  const netPayable = round2(gross + tax.total - totalDeductions);
  if (netPayable < 0) throw badRequest('Deductions exceed the bill value including GST');
  return {
    gross, retention, tds, materialRecovery, advanceRecovery, penalties, otherDeductions, totalDeductions,
    cgst: tax.cgst, sgst: tax.sgst, igst: tax.igst, gstTotal: tax.total, netPayable
  };
};

export const SUB_APPROVAL_ACCOUNTS: SystemAccountKey[] = [
  'SUBCONTRACT_CHARGES', 'INPUT_CGST', 'INPUT_SGST', 'INPUT_IGST', 'PAYABLES', 'RETENTION_PAYABLE', 'TDS_PAYABLE',
  'ADVANCES_TO_VENDORS', 'MATERIAL_CONSUMPTION', 'SITE_EXPENSES'
];

/** Accounts a work-order payment can touch. */
export const PAYMENT_ACCOUNTS: SystemAccountKey[] = ['PAYABLES', 'ADVANCES_TO_VENDORS', 'BANK', 'CASH'];

/** The approval journal: subcontract cost and input GST against payable, retention, TDS and recoveries. */
export const approvalLines = (bill: ISubcontractBill, t: ISubcontractBillTotals): PostingLine[] => {
  const project = bill.project;
  const ref = bill.billNumber || `${bill.subcontractorName} bill ${bill.sequence}`;
  return [
    { account: 'SUBCONTRACT_CHARGES', debit: t.gross, project, description: `${ref} work done` },
    { account: 'INPUT_CGST', debit: t.cgst, project, description: `${ref} CGST` },
    { account: 'INPUT_SGST', debit: t.sgst, project, description: `${ref} SGST` },
    { account: 'INPUT_IGST', debit: t.igst, project, description: `${ref} IGST` },
    { account: 'PAYABLES', credit: t.netPayable, project, description: `${ref} net payable to ${bill.subcontractorName}` },
    { account: 'RETENTION_PAYABLE', credit: t.retention, project, description: `${ref} retention held` },
    { account: 'TDS_PAYABLE', credit: t.tds, project, description: `${ref} TDS u/s 194C` },
    { account: 'ADVANCES_TO_VENDORS', credit: t.advanceRecovery, project, description: `${ref} advance recovered` },
    { account: 'MATERIAL_CONSUMPTION', credit: t.materialRecovery, project, description: `${ref} material issued, recovered` },
    { account: 'SITE_EXPENSES', credit: round2(t.penalties + t.otherDeductions), project, description: `${ref} penalties and other recoveries` }
  ];
};

export interface WorkOrderPaymentInput {
  amount: number;
  date: Date;
  method: 'bank-transfer' | 'cheque' | 'cash' | 'upi' | 'other';
  reference?: string;
  notes?: string;
  kind: WorkOrderPaymentKind;
  bill?: ISubcontractBill;
}

/**
 * Pays a subcontractor against a work order and posts it: an advance as Dr Advances to
 * Subcontractors, anything else as Dr Accounts Payable; Cr Bank (Cash for cash payments).
 * A bill payment also settles that bill. The caller saves nothing else; both documents are saved here.
 */
export const recordWorkOrderPayment = async (
  workOrder: IWorkOrder,
  input: WorkOrderPaymentInput,
  userId: unknown,
  session: ClientSession
) => {
  const amount = round2(input.amount);
  const { bill } = input;
  if (bill) {
    if (String(bill.workOrder) !== String(workOrder._id)) throw badRequest('The bill belongs to another work order');
    if (bill.status !== 'approved') throw conflict('Payments can be made only against an approved bill');
    const due = round2((bill.totals?.netPayable || 0) - (bill.paidAmount || 0));
    if (amount > due + 0.005) throw badRequest(`The amount exceeds the ${due} still payable on this bill`);
  } else {
    if (!['issued', 'in-progress', 'completed'].includes(workOrder.status)) {
      throw conflict('Advance and on-account payments can be recorded only for issued, in-progress or completed work orders');
    }
    if (round2(workOrder.totalPaid + amount) > workOrder.totalAmount + 0.005) {
      throw badRequest(`The payment exceeds the work order's unpaid balance of ${round2(workOrder.totalAmount - workOrder.totalPaid)}`);
    }
  }

  const ref = bill?.billNumber || workOrder.woNumber;
  const debitAccount = input.kind === 'advance' ? 'ADVANCES_TO_VENDORS' as const : 'PAYABLES' as const;
  const what = input.kind === 'advance' ? 'Advance' : bill ? 'Payment' : 'On-account payment';
  const entry = await postJournal({
    date: input.date,
    description: `${what} to ${workOrder.subcontractorName} against ${ref}`,
    reference: input.reference || ref,
    sourceType: 'VOUCHER',
    sourceId: (bill?._id ?? workOrder._id) as Types.ObjectId,
    createdBy: userId as Types.ObjectId,
    session,
    lines: [
      { account: debitAccount, debit: amount, project: workOrder.project, description: `${what} ${ref}` },
      { account: cashAccount(input.method), credit: amount, project: workOrder.project, description: `${what} ${ref}` }
    ]
  });

  workOrder.payments.push({
    amount,
    paymentDate: input.date,
    paymentReference: input.reference,
    paymentMethod: input.method,
    kind: input.kind,
    subcontractBill: bill?._id as Types.ObjectId | undefined,
    journalEntry: entry._id,
    notes: input.notes,
    recordedBy: userId as Types.ObjectId
  });
  workOrder.totalPaid = round2(workOrder.totalPaid + amount);
  await workOrder.save({ session });

  if (bill) {
    bill.payments.push({
      date: input.date, amount, method: input.method, reference: input.reference,
      journalEntry: entry._id, recordedBy: userId as Types.ObjectId, recordedAt: new Date()
    });
    bill.paidAmount = round2((bill.paidAmount || 0) + amount);
    if (bill.paidAmount >= (bill.totals?.netPayable || 0) - 0.005) bill.status = 'paid';
    await bill.save({ session });
  }
  return entry;
};

