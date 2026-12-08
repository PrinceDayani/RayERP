import { ClientSession, Types } from 'mongoose';
import BOQ from '../../models/BOQ';
import { calculateItemAmount, calculateItemProgress } from '../../utils/boqCalculations';
import { conflict, notFound, round2, round3, sameId } from './contractsHelpers';

/** BOQ statuses that measurements may be recorded and verified against. */
export const MEASURABLE_BOQ_STATUSES = ['approved', 'active'] as const;

/**
 * Adds `delta` (negative to take back) to a BOQ item's executed quantity, the cumulative verified
 * measured quantity, and refreshes its executed amount and completion. The BOQ's pre-save hook
 * recomputes the document totals. Item ids are kept as they are.
 */
export const applyExecutedQuantity = async (
  boqId: Types.ObjectId | string,
  itemId: Types.ObjectId | string,
  delta: number,
  session: ClientSession
) => {
  const boq = await BOQ.findById(boqId).session(session);
  if (!boq) throw notFound('BOQ');
  if (boq.status === 'closed') throw conflict('The BOQ is closed; its quantities can no longer change');
  const item = boq.items.find(entry => sameId((entry as any)._id, itemId));
  if (!item) throw notFound('BOQ item');
  item.actualQuantity = round3(Math.max(0, (item.actualQuantity || 0) + delta));
  item.actualAmount = round2(calculateItemAmount(item.actualQuantity, item.unitRate));
  item.completionPercentage = calculateItemProgress(item);
  if (item.status === 'not-started' && item.actualQuantity > 0) item.status = 'in-progress';
  await boq.save({ session });
};
