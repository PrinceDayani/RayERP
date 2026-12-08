import { ClientSession, Types } from 'mongoose';
import BOQ from '../../models/BOQ';
import Project from '../../models/Project';
import { PostingLine, SystemAccountKey } from '../../utils/glPosting';
import Measurement from './Measurement';
import RABill, { IRABill, IRABillDeductions, IRABillGst, IRABillLine, IRABillTotals } from './RABill';
import ClientAdvance from './ClientAdvance';
import ContractSetting, { CONTRACT_DEFAULTS } from './ContractSetting';
import { companyStateCode, gstTypeFor, partyTaxIdentity, splitGst, stateFromAddress } from './contractTaxes';
import {
  badRequest, conflict, deductionLines, notFound, numberOr, oneOf, optionalObjectId, percent, round2, round3
} from './contractsHelpers';

/** Bills whose quantities count as billed and whose recoveries count against advances. */
export const RA_OPEN_STATUSES = ['submitted', 'certified', 'paid'];
/** BOQ statuses a client bill may price: the current one, or an earlier version still holding unbilled work. */
const BILLABLE_BOQ_STATUSES = ['approved', 'active', 'revised'];

export interface ContractTerms {
  retentionPercent: number;
  advanceRecoveryPercent: number;
  tdsPercent: number;
  labourCessPercent: number;
  securityDepositPercent: number;
  gstRate: number;
  clientGstin?: string;
  clientStateCode?: string;
}

export const loadContractTerms = async (project: Types.ObjectId, session?: ClientSession): Promise<ContractTerms> => {
  const saved = await ContractSetting.findOne({ project }).session(session ?? null).lean();
  return {
    retentionPercent: saved?.retentionPercent ?? CONTRACT_DEFAULTS.retentionPercent,
    advanceRecoveryPercent: saved?.advanceRecoveryPercent ?? CONTRACT_DEFAULTS.advanceRecoveryPercent,
    tdsPercent: saved?.tdsPercent ?? CONTRACT_DEFAULTS.tdsPercent,
    labourCessPercent: saved?.labourCessPercent ?? CONTRACT_DEFAULTS.labourCessPercent,
    securityDepositPercent: saved?.securityDepositPercent ?? CONTRACT_DEFAULTS.securityDepositPercent,
    gstRate: saved?.gstRate ?? CONTRACT_DEFAULTS.gstRate,
    clientGstin: saved?.clientGstin,
    clientStateCode: saved?.clientStateCode
  };
};

export const defaultRaDeductions = (terms: ContractTerms): IRABillDeductions => ({
  retentionPercent: terms.retentionPercent,
  advanceRecoveryMode: 'percent',
  advanceRecoveryValue: terms.advanceRecoveryPercent,
  tdsPercent: terms.tdsPercent,
  labourCessPercent: terms.labourCessPercent,
  securityDepositPercent: terms.securityDepositPercent,
  others: []
});

/** Deductions from the request, each falling back to `base` when not sent. */
export const parseRaDeductions = (body: any, base: IRABillDeductions): IRABillDeductions => {
  const input = body && typeof body === 'object' ? body : {};
  const advanceRecoveryMode = input.advanceRecoveryMode === undefined
    ? base.advanceRecoveryMode
    : oneOf(input.advanceRecoveryMode, ['amount', 'percent'] as const, 'advanceRecoveryMode');
  return {
    retentionPercent: percent(input.retentionPercent, 'retentionPercent', base.retentionPercent),
    advanceRecoveryMode,
    advanceRecoveryValue: advanceRecoveryMode === 'percent'
      ? percent(input.advanceRecoveryValue, 'advanceRecoveryValue', base.advanceRecoveryValue)
      : numberOr(input.advanceRecoveryValue, 'advanceRecoveryValue', base.advanceRecoveryValue),
    tdsPercent: percent(input.tdsPercent, 'tdsPercent', base.tdsPercent),
    labourCessPercent: percent(input.labourCessPercent, 'labourCessPercent', base.labourCessPercent),
    securityDepositPercent: percent(input.securityDepositPercent, 'securityDepositPercent', base.securityDepositPercent),
    others: input.others === undefined ? base.others : deductionLines(input.others, 'others')
  };
};

/**
 * GST on the bill: the rate, and CGST+SGST or IGST from the company's state against the client's.
 * The client's state comes from the request, else the bill, else the project contract terms, else
 * the client contact's address. An explicit `type` overrides the comparison.
 */
export const resolveRaGst = async (project: Types.ObjectId, body: any, current: IRABillGst | undefined, terms: ContractTerms): Promise<IRABillGst> => {
  const input = body && typeof body === 'object' ? body : {};
  const rate = percent(input.rate, 'GST rate', current?.rate ?? terms.gstRate);
  let clientGstin = current?.clientGstin ?? terms.clientGstin;
  let clientStateCode = current?.clientStateCode ?? terms.clientStateCode;
  if ('clientGstin' in input || 'clientState' in input) {
    const identity = partyTaxIdentity(input.clientGstin, input.clientState, 'Client');
    clientGstin = identity.gstin;
    clientStateCode = identity.stateCode;
  }
  if (!clientStateCode) {
    const found: any = await Project.findById(project).select('clientContact').populate('clientContact', 'address').lean();
    clientStateCode = stateFromAddress(found?.clientContact?.address);
  }
  const companyCode = await companyStateCode();
  const type = input.type
    ? oneOf(input.type, ['INTRA', 'INTER'] as const, 'GST type')
    : gstTypeFor(companyCode, clientStateCode, current?.type ?? 'INTRA');
  return { rate, type, companyStateCode: companyCode, clientStateCode, clientGstin };
};

/** The BOQ a bill prices: the one asked for, else the project's active BOQ. */
export const resolveBillBoq = async (project: Types.ObjectId, requested: unknown, session?: ClientSession) => {
  const boqId = optionalObjectId(requested, 'boq');
  const boq = boqId
    ? await BOQ.findOne({ _id: boqId, project }).session(session ?? null).lean()
    : await BOQ.findOne({ project, status: 'active' }).sort({ version: -1 }).session(session ?? null).lean();
  if (!boq) throw notFound(boqId ? 'BOQ' : 'Active BOQ for this project');
  if (!BILLABLE_BOQ_STATUSES.includes(boq.status)) throw conflict('Only an approved, active or revised BOQ can be billed');
  return boq;
};

/** Advances received less recoveries on the bills in `statuses` (certified figures where certified). */
export const clientAdvanceOutstanding = async (
  project: Types.ObjectId,
  statuses: string[],
  excludeBill?: Types.ObjectId,
  session?: ClientSession
): Promise<number> => {
  const [received] = await ClientAdvance.aggregate([
    { $match: { project, status: 'posted' } },
    { $group: { _id: null, total: { $sum: '$amount' } } }
  ]).session(session ?? null);
  const filter: Record<string, unknown> = { project, status: { $in: statuses } };
  if (excludeBill) filter._id = { $ne: excludeBill };
  const bills = await RABill.find(filter).select('claimed.advanceRecovery certified.advanceRecovery').session(session ?? null).lean();
  const recovered = bills.reduce((sum, bill) => sum + ((bill.certified ?? bill.claimed)?.advanceRecovery || 0), 0);
  return round2(Math.max(0, (received?.total || 0) - recovered));
};

/**
 * Lines of a bill: per BOQ item, quantities billed on earlier open bills (previous), verified
 * unbilled measurements dated in the period (this), and their sum (cumulative), at the BOQ rate.
 */
export const computeRaLines = async (input: {
  project: Types.ObjectId;
  boq: any;
  from: Date;
  to: Date;
  billId?: Types.ObjectId;
  session?: ClientSession;
}) => {
  const { project, boq, from, to, billId, session } = input;
  const measurements = await Measurement.find({
    project, scope: 'client', boq: boq._id, status: 'verified', raBill: null, date: { $gte: from, $lte: to }
  }).select('_id boqItemId quantity').session(session ?? null).lean();
  const previousFilter: Record<string, unknown> = { project, boq: boq._id, status: { $in: RA_OPEN_STATUSES } };
  if (billId) previousFilter._id = { $ne: billId };
  const previousBills = await RABill.find(previousFilter).select('lines.boqItemId lines.thisQty').session(session ?? null).lean();

  const thisQty = new Map<string, number>();
  measurements.forEach(m => thisQty.set(String(m.boqItemId), (thisQty.get(String(m.boqItemId)) || 0) + m.quantity));
  const previousQty = new Map<string, number>();
  previousBills.forEach(bill => bill.lines.forEach(line =>
    previousQty.set(String(line.boqItemId), (previousQty.get(String(line.boqItemId)) || 0) + line.thisQty)));

  const lines: IRABillLine[] = [];
  const warnings: string[] = [];
  const known = new Set<string>();
  for (const item of boq.items as any[]) {
    const key = String(item._id);
    known.add(key);
    const current = round3(thisQty.get(key) || 0);
    const previous = round3(previousQty.get(key) || 0);
    if (!current && !previous) continue;
    const cumulative = round3(current + previous);
    const rate = Number(item.unitRate) || 0;
    lines.push({
      boqItemId: item._id,
      itemCode: item.itemCode,
      description: item.description,
      unit: item.unit,
      rate,
      plannedQty: Number(item.plannedQuantity) || 0,
      previousQty: previous,
      thisQty: current,
      cumulativeQty: cumulative,
      previousAmount: round2(previous * rate),
      thisAmount: round2(current * rate),
      cumulativeAmount: round2(cumulative * rate)
    });
    if (cumulative > (Number(item.plannedQuantity) || 0) + 1e-9) {
      warnings.push(`${item.itemCode}: cumulative quantity ${cumulative} ${item.unit} exceeds the BOQ quantity ${item.plannedQuantity}`);
    }
  }
  const usable = measurements.filter(m => known.has(String(m.boqItemId)));
  if (usable.length < measurements.length) warnings.push('Some measurements refer to items no longer in this BOQ and were left out');
  const gross = round2(lines.reduce((sum, line) => sum + line.thisAmount, 0));
  return { lines, measurementIds: usable.map(m => m._id as Types.ObjectId), gross, warnings };
};

/** Deductions, GST and net receivable on a gross value. Advance recovery is capped at what is outstanding. */
export const computeRaTotals = (gross: number, d: IRABillDeductions, gst: IRABillGst, advanceOutstanding: number): IRABillTotals => {
  const pct = (rate: number) => round2((gross * rate) / 100);
  const requestedAdvance = d.advanceRecoveryMode === 'percent' ? (gross * d.advanceRecoveryValue) / 100 : d.advanceRecoveryValue;
  const advanceRecovery = round2(Math.max(0, Math.min(requestedAdvance, advanceOutstanding, gross)));
  const retention = pct(d.retentionPercent);
  const tds = pct(d.tdsPercent);
  const labourCess = pct(d.labourCessPercent);
  const securityDeposit = pct(d.securityDepositPercent);
  const otherDeductions = round2((d.others || []).reduce((sum, row) => sum + (row.amount || 0), 0));
  const tax = splitGst(gross, gst.rate, gst.type);
  const totalDeductions = round2(retention + advanceRecovery + tds + labourCess + securityDeposit + otherDeductions);
  const netReceivable = round2(gross + tax.total - totalDeductions);
  if (netReceivable < 0) throw badRequest('Deductions exceed the bill value including GST');
  return {
    gross, retention, advanceRecovery, tds, labourCess, securityDeposit, otherDeductions, totalDeductions,
    cgst: tax.cgst, sgst: tax.sgst, igst: tax.igst, gstTotal: tax.total, netReceivable
  };
};

/** Certified lines from the client's certified quantities (default: as claimed), each at most the claimed quantity. */
export const certifyLines = (bill: IRABill, input: unknown): { lines: IRABillLine[]; gross: number } => {
  const requested = new Map<string, unknown>();
  if (input !== undefined && input !== null) {
    if (!Array.isArray(input)) throw badRequest('lines must be a list');
    input.forEach((row: any) => {
      if (row && typeof row === 'object' && row.boqItemId !== undefined) requested.set(String(row.boqItemId), row.certifiedQty);
    });
  }
  const lines = bill.lines.map(line => {
    const plain = typeof (line as any).toObject === 'function' ? (line as any).toObject() : { ...line };
    const value = requested.get(String(line.boqItemId));
    const certifiedQty = value === undefined || value === null || value === ''
      ? line.thisQty
      : round3(numberOr(value, `Certified quantity of ${line.itemCode}`, line.thisQty, 1e9));
    if (certifiedQty > line.thisQty + 1e-9) {
      throw badRequest(`Certified quantity of ${line.itemCode} cannot exceed the claimed ${line.thisQty}`);
    }
    return { ...plain, certifiedQty, certifiedAmount: round2(certifiedQty * line.rate) } as IRABillLine;
  });
  return { lines, gross: round2(lines.reduce((sum, line) => sum + (line.certifiedAmount || 0), 0)) };
};

export const RA_CERTIFICATION_ACCOUNTS: SystemAccountKey[] = [
  'RECEIVABLES', 'RETENTION_RECEIVABLE', 'TDS_RECEIVABLE', 'ADVANCES_FROM_CLIENTS', 'SITE_EXPENSES', 'SECURITY_DEPOSITS',
  'CONTRACT_REVENUE', 'OUTPUT_CGST', 'OUTPUT_SGST', 'OUTPUT_IGST'
];

/** The certification journal: receivable, retention, TDS, advance recovery and cess against revenue and output GST. */
export const certificationLines = (bill: IRABill, t: IRABillTotals): PostingLine[] => {
  const project = bill.project;
  const ref = bill.billNumber || bill.raNumber;
  return [
    { account: 'RECEIVABLES', debit: t.netReceivable, project, description: `${ref} net receivable` },
    { account: 'RETENTION_RECEIVABLE', debit: t.retention, project, description: `${ref} retention held by client` },
    { account: 'TDS_RECEIVABLE', debit: t.tds, project, description: `${ref} TDS deducted by client` },
    { account: 'ADVANCES_FROM_CLIENTS', debit: t.advanceRecovery, project, description: `${ref} mobilisation advance recovered` },
    { account: 'SITE_EXPENSES', debit: t.labourCess, project, description: `${ref} labour welfare cess deducted` },
    { account: 'SECURITY_DEPOSITS', debit: t.securityDeposit, project, description: `${ref} security deposit held by client` },
    { account: 'SITE_EXPENSES', debit: t.otherDeductions, project, description: `${ref} other deductions by client` },
    { account: 'CONTRACT_REVENUE', credit: t.gross, project, description: `${ref} work done` },
    { account: 'OUTPUT_CGST', credit: t.cgst, project, description: `${ref} CGST` },
    { account: 'OUTPUT_SGST', credit: t.sgst, project, description: `${ref} SGST` },
    { account: 'OUTPUT_IGST', credit: t.igst, project, description: `${ref} IGST` }
  ];
};

/** Next RA number in the project: one more than the highest so far. */
export const nextRaSequence = async (project: Types.ObjectId, session?: ClientSession) => {
  const last = await RABill.findOne({ project }).sort({ raSequence: -1 }).select('raSequence').session(session ?? null).lean();
  return (last?.raSequence || 0) + 1;
};

/** Marks a bill's measurements as billed; fails if any was taken by another bill or reopened meanwhile. */
export const markMeasurementsBilled = async (
  field: 'raBill' | 'subcontractBill',
  billId: Types.ObjectId,
  ids: Types.ObjectId[],
  session: ClientSession
) => {
  if (!ids.length) return;
  const result = await Measurement.updateMany(
    { _id: { $in: ids }, status: 'verified', [field]: null },
    { $set: { [field]: billId } },
    { session }
  );
  if (result.modifiedCount !== ids.length) {
    throw conflict('Some measurements on this bill changed meanwhile; refresh the bill and retry');
  }
};

export const unmarkMeasurements = async (field: 'raBill' | 'subcontractBill', billId: Types.ObjectId, session: ClientSession) => {
  await Measurement.updateMany({ [field]: billId }, { $unset: { [field]: 1 } }, { session });
};
