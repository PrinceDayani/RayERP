import { Types } from 'mongoose';
import BOQ from '../../models/BOQ';
import ChartOfAccount from '../../models/ChartOfAccount';
import JournalEntry from '../../models/JournalEntry';
import Measurement from './Measurement';
import RABill from './RABill';
import { RA_OPEN_STATUSES } from './raBillService';
import { round2, round3 } from './contractsHelpers';

const toId = (value: Types.ObjectId | string) => (value instanceof Types.ObjectId ? value : new Types.ObjectId(String(value)));

/**
 * Earned value from the project's active BOQ: planned value is the BOQ's planned amount and earned
 * value is executed (verified) quantity x rate summed over items. Null when there is no active BOQ
 * with planned amounts, so callers can fall back to another method.
 */
export const boqEarnedValue = async (projectId: Types.ObjectId | string) => {
  const boq = await BOQ.findOne({ project: toId(projectId), status: 'active' }).sort({ version: -1 }).select('items.plannedAmount items.actualQuantity items.unitRate').lean();
  if (!boq) return null;
  const plannedValue = round2(boq.items.reduce((sum, item) => sum + (item.plannedAmount || 0), 0));
  if (!(plannedValue > 0)) return null;
  const earnedValue = round2(boq.items.reduce((sum, item) => sum + (item.actualQuantity || 0) * (item.unitRate || 0), 0));
  return { boqId: boq._id, plannedValue, earnedValue };
};

/** Cost to date: posted journal lines tagged with the project on expense accounts, debit less credit. */
export const projectCostToDate = async (projectId: Types.ObjectId | string): Promise<number> => {
  const project = toId(projectId);
  const [row] = await JournalEntry.aggregate([
    { $match: { 'lines.project': project, status: 'POSTED' } },
    { $unwind: '$lines' },
    { $match: { 'lines.project': project } },
    { $group: { _id: '$lines.account', debit: { $sum: '$lines.debit' }, credit: { $sum: '$lines.credit' } } },
    { $lookup: { from: ChartOfAccount.collection.name, localField: '_id', foreignField: '_id', as: 'account' } },
    { $unwind: '$account' },
    { $match: { 'account.type': 'EXPENSE' } },
    { $group: { _id: null, cost: { $sum: { $subtract: ['$debit', '$credit'] } } } }
  ]);
  return round2(row?.cost || 0);
};

/**
 * Quantity-based progress of a project against a BOQ (the active one unless given): per item the
 * planned, executed, measured and billed quantities and amounts, and in total earned value,
 * billed, certified and received to date, cost to date, cost to complete and CPI.
 */
export const projectProgress = async (projectId: Types.ObjectId, boqId?: Types.ObjectId) => {
  const boq = boqId
    ? await BOQ.findOne({ _id: boqId, project: projectId }).lean()
    : await BOQ.findOne({ project: projectId, status: 'active' }).sort({ version: -1 }).lean();
  const costToDate = await projectCostToDate(projectId);
  if (!boq) return { boq: null, items: [], totals: null, costToDate };

  const [measured, bills] = await Promise.all([
    Measurement.aggregate([
      { $match: { boq: boq._id, scope: 'client', status: 'verified' } },
      { $group: { _id: '$boqItemId', quantity: { $sum: '$quantity' } } }
    ]),
    RABill.find({ project: projectId, boq: boq._id, status: { $in: RA_OPEN_STATUSES } })
      .select('status lines.boqItemId lines.thisQty lines.thisAmount lines.certifiedAmount claimed.gross certified.gross receivedAmount')
      .lean()
  ]);
  const measuredQty = new Map(measured.map(row => [String(row._id), row.quantity as number]));
  const billedQty = new Map<string, number>();
  const billedAmount = new Map<string, number>();
  const certifiedAmount = new Map<string, number>();
  for (const bill of bills) {
    for (const line of bill.lines) {
      const key = String(line.boqItemId);
      billedQty.set(key, (billedQty.get(key) || 0) + line.thisQty);
      billedAmount.set(key, (billedAmount.get(key) || 0) + line.thisAmount);
      if (bill.status !== 'submitted') certifiedAmount.set(key, (certifiedAmount.get(key) || 0) + (line.certifiedAmount || 0));
    }
  }

  const items = boq.items.map((item: any) => {
    const key = String(item._id);
    const rate = item.unitRate || 0;
    const executedQty = round3(item.actualQuantity || 0);
    const plannedAmount = round2(item.plannedAmount || 0);
    const earnedValue = round2(executedQty * rate);
    return {
      boqItemId: item._id,
      itemCode: item.itemCode,
      description: item.description,
      category: item.category,
      unit: item.unit,
      rate,
      plannedQty: item.plannedQuantity || 0,
      plannedAmount,
      executedQty,
      measuredQty: round3(measuredQty.get(key) || 0),
      executedAmount: earnedValue,
      percentComplete: item.plannedQuantity > 0 ? round2(Math.min(100, (executedQty / item.plannedQuantity) * 100)) : 0,
      billedQty: round3(billedQty.get(key) || 0),
      billedAmount: round2(billedAmount.get(key) || 0),
      certifiedAmount: round2(certifiedAmount.get(key) || 0)
    };
  });

  const plannedValue = round2(items.reduce((sum, item) => sum + item.plannedAmount, 0));
  const earnedValue = round2(items.reduce((sum, item) => sum + item.executedAmount, 0));
  const billedToDate = round2(bills.reduce((sum, bill) => sum + (bill.claimed?.gross || 0), 0));
  const certifiedToDate = round2(bills.filter(b => b.status !== 'submitted').reduce((sum, bill) => sum + (bill.certified?.gross || 0), 0));
  const receivedToDate = round2(bills.reduce((sum, bill) => sum + (bill.receivedAmount || 0), 0));
  const cpi = costToDate > 0 ? round2(earnedValue / costToDate) : null;
  return {
    boq: { _id: boq._id, version: boq.version, status: boq.status, currency: boq.currency },
    items,
    totals: {
      plannedValue,
      earnedValue,
      percentComplete: plannedValue > 0 ? round2((earnedValue / plannedValue) * 100) : 0,
      billedToDate,
      certifiedToDate,
      receivedToDate,
      costToDate,
      costToComplete: round2(Math.max(0, plannedValue - earnedValue)),
      cpi,
      estimateAtCompletion: cpi && cpi > 0 ? round2(plannedValue / cpi) : null
    },
    costToDate
  };
};
