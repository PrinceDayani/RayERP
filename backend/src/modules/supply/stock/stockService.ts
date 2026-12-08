import { ClientSession, Types } from 'mongoose';
import StockBalance from './StockBalance';
import StockMovement, { IStockMovement, MovementType, SourceType } from './StockMovement';
import { Applied, applyInflow, applyOutflow, applyReversal, InconsistentReversalError, InsufficientStockError } from './valuation';
import { conflict } from '../shared/http';

const INFLOW: MovementType[] = ['OPENING', 'RECEIPT', 'TRANSFER_IN', 'RETURN'];
const OUTFLOW: MovementType[] = ['ISSUE', 'TRANSFER_OUT'];

export interface MovementInput {
  store: Types.ObjectId;
  item: Types.ObjectId;
  /** Shown in error messages, e.g. "CEM-OPC53 Cement OPC 53". */
  itemLabel: string;
  type: MovementType;
  /** ADJUSTMENT may go either way; every other type has a fixed direction. */
  direction?: 'in' | 'out';
  quantity: number;
  /** Required for inflows; outflows go at the current average cost. */
  rate?: number;
  date: Date;
  sourceType: SourceType;
  sourceId: Types.ObjectId;
  sourceNumber: string;
  project?: Types.ObjectId;
  boqItem?: Types.ObjectId;
  activity?: string;
  remarks?: string;
  createdBy: Types.ObjectId;
}

const directionOf = (input: MovementInput): 'in' | 'out' => {
  if (INFLOW.includes(input.type)) return 'in';
  if (OUTFLOW.includes(input.type)) return 'out';
  if (!input.direction) throw new Error('ADJUSTMENT movements need a direction');
  return input.direction;
};

const loadBalance = (store: Types.ObjectId, item: Types.ObjectId, session: ClientSession) =>
  StockBalance.findOneAndUpdate(
    { store, item },
    { $setOnInsert: { store, item, quantity: 0, value: 0, avgCost: 0, version: 0 } },
    { upsert: true, new: true, session }
  );

const saveBalance = async (balanceId: Types.ObjectId, version: number, next: Applied, date: Date, session: ClientSession) => {
  const result = await StockBalance.updateOne(
    { _id: balanceId, version },
    { $set: { quantity: next.quantity, value: next.value, avgCost: next.avgCost, lastMovementAt: date }, $inc: { version: 1 } },
    { session }
  );
  if (result.matchedCount !== 1) throw conflict('Stock changed while this was being posted; please try again');
};

/** Posts one movement and moves the store-item balance with it. Must run inside a transaction. */
export const postMovement = async (input: MovementInput, session: ClientSession): Promise<IStockMovement> => {
  const balance = await loadBalance(input.store, input.item, session);
  let next: Applied;
  try {
    next = directionOf(input) === 'in'
      ? applyInflow(balance, input.quantity, input.rate ?? 0)
      : applyOutflow(balance, input.quantity);
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      throw conflict(`Not enough ${input.itemLabel} in stock: ${error.available} available, ${error.requested} needed`);
    }
    throw error;
  }
  await saveBalance(balance._id as Types.ObjectId, balance.version, next, input.date, session);
  const [movement] = await StockMovement.create([{
    store: input.store,
    item: input.item,
    type: input.type,
    date: input.date,
    quantity: next.movementQty,
    rate: next.rate,
    value: next.movementValue,
    balanceQty: next.quantity,
    balanceValue: next.value,
    seq: balance.version + 1,
    project: input.project,
    boqItem: input.boqItem,
    activity: input.activity,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    sourceNumber: input.sourceNumber,
    remarks: input.remarks,
    createdBy: input.createdBy
  }], { session });
  return movement;
};

/**
 * Reverses every movement a document posted, at their original quantities and values, newest
 * first. Returns the reversal movements. Must run inside a transaction.
 */
export const reverseDocumentMovements = async (
  sourceType: SourceType,
  sourceId: Types.ObjectId,
  createdBy: Types.ObjectId,
  remarks: string,
  session: ClientSession,
  labelFor: (itemId: string) => string
): Promise<IStockMovement[]> => {
  const originals = await StockMovement.find({ sourceType, sourceId, reversalOf: null }).sort({ createdAt: -1, _id: -1 }).session(session);
  const reversals: IStockMovement[] = [];
  const date = new Date();
  for (const original of originals) {
    const balance = await loadBalance(original.store, original.item, session);
    let next: Applied;
    try {
      next = applyReversal(balance, original);
    } catch (error) {
      const label = labelFor(String(original.item));
      if (error instanceof InsufficientStockError) {
        throw conflict(`Cannot reverse: only ${error.available} of ${label} left in the store`);
      }
      if (error instanceof InconsistentReversalError) {
        throw conflict(`Cannot reverse exactly: ${label} has been consumed or revalued since. Correct it with a stock adjustment instead`);
      }
      throw error;
    }
    await saveBalance(balance._id as Types.ObjectId, balance.version, next, date, session);
    const [reversal] = await StockMovement.create([{
      store: original.store,
      item: original.item,
      type: original.type,
      date,
      quantity: next.movementQty,
      rate: original.rate,
      value: next.movementValue,
      balanceQty: next.quantity,
      balanceValue: next.value,
      seq: balance.version + 1,
      project: original.project,
      boqItem: original.boqItem,
      activity: original.activity,
      sourceType,
      sourceId,
      sourceNumber: original.sourceNumber,
      reversalOf: original._id,
      remarks,
      createdBy
    }], { session });
    reversals.push(reversal);
  }
  return reversals;
};

/** Net quantity and value issued to a project from a store (issues less returns), per item. */
export const netIssued = async (store: Types.ObjectId, project: Types.ObjectId, itemIds: Types.ObjectId[], session?: ClientSession) => {
  const rows = await StockMovement.aggregate([
    { $match: { store, project, item: { $in: itemIds }, type: { $in: ['ISSUE', 'RETURN'] } } },
    { $group: { _id: '$item', quantity: { $sum: '$quantity' }, value: { $sum: '$value' } } }
  ]).session(session || null);
  return new Map(rows.map(r => [String(r._id), { quantity: -r.quantity, value: -r.value }]));
};
