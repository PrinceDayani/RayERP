import { Request, Response } from 'express';
import { Types } from 'mongoose';
import StockTransfer from './StockTransfer';
import InventoryStore from '../stores/InventoryStore';
import { postMovement } from './stockService';
import { roundMoney } from './valuation';
import { cancelReason, itemLabel, loadActiveStore, loadItems } from './documentHelpers';
import { assertStoreAccess, canUseStore, inTransaction, storeFilter } from '../shared/access';
import {
  badRequest, businessDate, conflict, forbidden, handler, lineArray, notFound, objectId, pagination, paramId,
  positiveNumber, queryEnum, queryId, text
} from '../shared/http';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { logger } from '../../../utils/logger';

const POPULATE = [
  { path: 'fromStore', select: 'name code project storekeeper' },
  { path: 'toStore', select: 'name code project storekeeper' },
  { path: 'lines.item', select: 'code name unit' },
  { path: 'createdBy', select: 'name email' },
  { path: 'receivedBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' }
];

/**
 * Dispatch: stock leaves the source store at average cost and is in transit until received.
 * Both stores sit on the one Inventory account, so transfers post no journal.
 */
export const createTransfer = handler('dispatch the transfer', async (req: Request, res: Response) => {
  const body = req.body || {};
  const fromStore = await loadActiveStore(objectId(body.fromStore, 'fromStore'), req.user, 'Source store');
  const toStore = await InventoryStore.findById(objectId(body.toStore, 'toStore'));
  if (!toStore) throw notFound('Destination store');
  if (!toStore.active) throw badRequest(`${toStore.name} is inactive`);
  if (String(fromStore._id) === String(toStore._id)) throw badRequest('Source and destination must be different stores');
  const dispatchDate = businessDate(body.dispatchDate, 'dispatchDate')!;
  const lines = lineArray(body.lines, 'lines').map((line, i) => ({
    item: objectId(line.item, `line ${i + 1} item`),
    quantity: positiveNumber(line.quantity, `line ${i + 1} quantity`)
  }));
  if (new Set(lines.map(l => String(l.item))).size !== lines.length) throw badRequest('Each item may appear only once per transfer');
  const items = await loadItems(lines.map(l => l.item));

  const transfer = await inTransaction(async session => {
    const transferNumber = await generateDocumentNumber('STR', session);
    const doc = new StockTransfer({
      transferNumber, fromStore: fromStore._id, toStore: toStore._id, dispatchDate,
      vehicleNo: text(body.vehicleNo, 'vehicleNo', 30), remarks: text(body.remarks, 'remarks', 500),
      lines: [], createdBy: req.user._id
    });
    for (const line of lines) {
      const movement = await postMovement({
        store: fromStore._id as Types.ObjectId, item: line.item, itemLabel: itemLabel(items.get(String(line.item))!),
        type: 'TRANSFER_OUT', quantity: line.quantity, date: dispatchDate,
        sourceType: 'TRANSFER', sourceId: doc._id as Types.ObjectId, sourceNumber: transferNumber,
        remarks: `To ${toStore.name}`, createdBy: req.user._id
      }, session);
      doc.lines.push({ item: line.item, quantity: -movement.quantity, rate: movement.rate, value: -movement.value });
    }
    doc.totalValue = roundMoney(doc.lines.reduce((sum, l) => sum + l.value, 0));
    await doc.save({ session });
    return doc;
  });

  logger.info('Stock transfer dispatched', { userId: String(req.user._id), transferId: String(transfer._id) });
  res.status(201).json({ success: true, data: transfer });
});

/** Receive an in-transit transfer into the destination at the dispatched values. */
export const receiveTransfer = handler('receive the transfer', async (req: Request, res: Response) => {
  const id = paramId(req, 'Transfer');
  const existing = await StockTransfer.findById(id).populate('toStore', 'name project storekeeper active').lean();
  if (!existing) throw notFound('Transfer');
  const toStore = existing.toStore as any;
  await assertStoreAccess(req.user, toStore);
  const receivedDate = businessDate(req.body?.receivedDate, 'receivedDate')!;
  if (receivedDate < new Date(new Date(existing.dispatchDate).toDateString())) throw badRequest('receivedDate cannot be before the dispatch date');
  const items = await loadItems(existing.lines.map(l => l.item), false);

  const doc = await inTransaction(async session => {
    const transfer = await StockTransfer.findById(id).session(session);
    if (!transfer || transfer.status !== 'in_transit') throw conflict('Only an in-transit transfer can be received');
    for (const line of transfer.lines) {
      await postMovement({
        store: transfer.toStore, item: line.item, itemLabel: itemLabel(items.get(String(line.item))!),
        type: 'TRANSFER_IN', quantity: line.quantity, rate: line.value / line.quantity, date: receivedDate,
        sourceType: 'TRANSFER', sourceId: transfer._id as Types.ObjectId, sourceNumber: transfer.transferNumber,
        remarks: 'Received', createdBy: req.user._id
      }, session);
    }
    transfer.set({ status: 'received', receivedDate, receivedBy: req.user._id });
    await transfer.save({ session });
    return transfer;
  });

  logger.info('Stock transfer received', { userId: String(req.user._id), transferId: String(doc._id) });
  res.json({ success: true, data: doc });
});

/** Cancel an in-transit transfer: the stock goes back into the source store at the dispatched values. */
export const cancelTransfer = handler('cancel the transfer', async (req: Request, res: Response) => {
  const id = paramId(req, 'Transfer');
  const reason = cancelReason(req.body);
  const existing = await StockTransfer.findById(id).populate('fromStore', 'name project storekeeper').lean();
  if (!existing) throw notFound('Transfer');
  await assertStoreAccess(req.user, existing.fromStore as any);
  const items = await loadItems(existing.lines.map(l => l.item), false);

  const doc = await inTransaction(async session => {
    const transfer = await StockTransfer.findById(id).session(session);
    if (!transfer || transfer.status !== 'in_transit') throw conflict('Only an in-transit transfer can be cancelled');
    for (const line of transfer.lines) {
      await postMovement({
        store: transfer.fromStore, item: line.item, itemLabel: itemLabel(items.get(String(line.item))!),
        type: 'TRANSFER_IN', quantity: line.quantity, rate: line.value / line.quantity, date: new Date(),
        sourceType: 'TRANSFER', sourceId: transfer._id as Types.ObjectId, sourceNumber: transfer.transferNumber,
        remarks: `Transfer cancelled: ${reason}`, createdBy: req.user._id
      }, session);
    }
    transfer.set({ status: 'cancelled', cancelledBy: req.user._id, cancelledAt: new Date(), cancelReason: reason });
    await transfer.save({ session });
    return transfer;
  });

  logger.info('Stock transfer cancelled', { userId: String(req.user._id), transferId: String(doc._id) });
  res.json({ success: true, data: doc });
});

export const listTransfers = handler('list transfers', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const conditions: Record<string, unknown>[] = [];
  const visible = await storeFilter(req.user);
  if (Object.keys(visible).length) {
    const ids = await InventoryStore.find(visible).distinct('_id');
    conditions.push({ $or: [{ fromStore: { $in: ids } }, { toStore: { $in: ids } }] });
  }
  const status = queryEnum(req, 'status', ['in_transit', 'received', 'cancelled'] as const);
  if (status) conditions.push({ status });
  const store = queryId(req, 'store');
  if (store) conditions.push({ $or: [{ fromStore: store }, { toStore: store }] });
  const filter = conditions.length ? { $and: conditions } : {};
  const [rows, total] = await Promise.all([
    StockTransfer.find(filter).populate(POPULATE).sort({ dispatchDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    StockTransfer.countDocuments(filter)
  ]);
  res.json({ success: true, data: rows, pagination: { page, limit, total } });
});

export const getTransfer = handler('load the transfer', async (req: Request, res: Response) => {
  const doc = await StockTransfer.findById(paramId(req, 'Transfer')).populate(POPULATE).lean();
  if (!doc) throw notFound('Transfer');
  if (!(await canUseStore(req.user, doc.fromStore as any)) && !(await canUseStore(req.user, doc.toStore as any))) throw forbidden();
  res.json({ success: true, data: doc });
});
