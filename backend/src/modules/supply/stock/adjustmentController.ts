import { Request, Response } from 'express';
import { Types } from 'mongoose';
import StockAdjustment, { ADJUSTMENT_REASONS } from './StockAdjustment';
import StockBalance from './StockBalance';
import StockMovement from './StockMovement';
import { postMovement, reverseDocumentMovements } from './stockService';
import { roundMoney } from './valuation';
import { cancelReason, itemLabel, loadActiveStore, loadItems, postIfValued } from './documentHelpers';
import { inTransaction, storeCondition, assertStoreAccess } from '../shared/access';
import {
  badRequest, businessDate, conflict, forbidden, handler, lineArray, nonNegativeNumber, notFound, objectId, oneOf,
  pagination, paramId, positiveNumber, queryEnum, queryId, text
} from '../shared/http';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { reverseJournal } from '../../../utils/glPosting';
import { hasPermission } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';

const POPULATE = [
  { path: 'store', select: 'name code project storekeeper' },
  { path: 'lines.item', select: 'code name unit' },
  { path: 'createdBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' }
];

const noDuplicates = (ids: Types.ObjectId[]) => {
  if (new Set(ids.map(String)).size !== ids.length) throw badRequest('Each item may appear only once per document');
};

/** Opening stock for items that have no movements in the store yet. Carries no journal: the GL opening balance is entered in finance. */
export const createOpening = handler('post opening stock', async (req: Request, res: Response) => {
  const body = req.body || {};
  const store = await loadActiveStore(objectId(body.store, 'store'), req.user);
  const date = businessDate(body.date, 'date')!;
  const remarks = text(body.remarks, 'remarks', 500);
  const lines = lineArray(body.lines, 'lines').map((line, i) => ({
    item: objectId(line.item, `line ${i + 1} item`),
    quantity: positiveNumber(line.quantity, `line ${i + 1} quantity`),
    rate: nonNegativeNumber(line.rate ?? 0, `line ${i + 1} rate`)
  }));
  noDuplicates(lines.map(l => l.item));
  const items = await loadItems(lines.map(l => l.item));

  const adjustment = await inTransaction(async session => {
    for (const line of lines) {
      if (await StockMovement.exists({ store: store._id, item: line.item }).session(session)) {
        throw conflict(`${itemLabel(items.get(String(line.item))!)} already has stock movements in ${store.name}; use an adjustment instead`);
      }
    }
    const adjustmentNumber = await generateDocumentNumber('ADJ', session);
    const doc = new StockAdjustment({ adjustmentNumber, kind: 'OPENING', store: store._id, date, remarks, lines: [], createdBy: req.user._id });
    for (const line of lines) {
      const movement = await postMovement({
        store: store._id as Types.ObjectId, item: line.item, itemLabel: itemLabel(items.get(String(line.item))!),
        type: 'OPENING', quantity: line.quantity, rate: line.rate, date,
        sourceType: 'OPENING', sourceId: doc._id as Types.ObjectId, sourceNumber: adjustmentNumber,
        remarks: 'Opening stock', createdBy: req.user._id
      }, session);
      doc.lines.push({ item: line.item, direction: 'in', quantity: movement.quantity, rate: movement.rate, value: movement.value });
    }
    doc.totalIn = roundMoney(doc.lines.reduce((sum, l) => sum + l.value, 0));
    await doc.save({ session });
    return doc;
  });

  logger.info('Opening stock posted', { userId: String(req.user._id), adjustmentId: String(adjustment._id), lines: adjustment.lines.length });
  res.status(201).json({ success: true, data: adjustment });
});

/** A stock correction. Gains are valued at the given rate (else the current average); losses at the average. */
export const createAdjustment = handler('post the stock adjustment', async (req: Request, res: Response) => {
  const body = req.body || {};
  const store = await loadActiveStore(objectId(body.store, 'store'), req.user);
  const date = businessDate(body.date, 'date')!;
  const reason = oneOf(body.reason, ADJUSTMENT_REASONS, 'reason');
  const remarks = text(body.remarks, 'remarks', 500, true);
  const lines = lineArray(body.lines, 'lines').map((line, i) => ({
    item: objectId(line.item, `line ${i + 1} item`),
    direction: oneOf(line.direction, ['in', 'out'] as const, `line ${i + 1} direction`),
    quantity: positiveNumber(line.quantity, `line ${i + 1} quantity`),
    rate: line.rate === undefined || line.rate === null || line.rate === '' ? undefined : positiveNumber(line.rate, `line ${i + 1} rate`)
  }));
  noDuplicates(lines.map(l => l.item));
  const items = await loadItems(lines.map(l => l.item));

  const adjustment = await inTransaction(async session => {
    const adjustmentNumber = await generateDocumentNumber('ADJ', session);
    const doc = new StockAdjustment({ adjustmentNumber, kind: 'ADJUSTMENT', store: store._id, date, reason, remarks, lines: [], createdBy: req.user._id });
    for (const line of lines) {
      const label = itemLabel(items.get(String(line.item))!);
      let rate = line.rate;
      if (line.direction === 'in' && rate === undefined) {
        const balance = await StockBalance.findOne({ store: store._id, item: line.item }).session(session).lean();
        if (!balance?.avgCost) throw badRequest(`Enter a rate for ${label}: it has no average cost in this store yet`);
        rate = balance.avgCost;
      }
      const movement = await postMovement({
        store: store._id as Types.ObjectId, item: line.item, itemLabel: label,
        type: 'ADJUSTMENT', direction: line.direction, quantity: line.quantity, rate, date,
        sourceType: 'ADJUSTMENT', sourceId: doc._id as Types.ObjectId, sourceNumber: adjustmentNumber,
        project: store.project, remarks: reason, createdBy: req.user._id
      }, session);
      doc.lines.push({ item: line.item, direction: line.direction, quantity: Math.abs(movement.quantity), rate: movement.rate, value: Math.abs(movement.value) });
    }
    doc.totalIn = roundMoney(doc.lines.filter(l => l.direction === 'in').reduce((sum, l) => sum + l.value, 0));
    doc.totalOut = roundMoney(doc.lines.filter(l => l.direction === 'out').reduce((sum, l) => sum + l.value, 0));
    const project = store.project;
    doc.journalEntry = await postIfValued({
      date,
      description: `Stock adjustment ${adjustmentNumber} at ${store.name} (${reason.replace('_', ' ')})`,
      reference: adjustmentNumber,
      sourceId: doc._id as Types.ObjectId,
      createdBy: req.user._id,
      lines: [
        { account: 'INVENTORY', debit: doc.totalIn, project, description: 'Stock gained' },
        { account: 'MATERIAL_CONSUMPTION', credit: doc.totalIn, project, description: 'Stock gained' },
        { account: 'MATERIAL_CONSUMPTION', debit: doc.totalOut, project, description: 'Stock written off' },
        { account: 'INVENTORY', credit: doc.totalOut, project, description: 'Stock written off' }
      ]
    }, session);
    await doc.save({ session });
    return doc;
  });

  logger.info('Stock adjustment posted', { userId: String(req.user._id), adjustmentId: String(adjustment._id) });
  res.status(201).json({ success: true, data: adjustment });
});

export const listAdjustments = handler('list stock adjustments', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const filter: Record<string, unknown> = {};
  const kind = queryEnum(req, 'kind', ['OPENING', 'ADJUSTMENT'] as const);
  if (kind) filter.kind = kind;
  const store = await storeCondition(req.user, queryId(req, 'store'));
  if (store) filter.store = store;
  const [rows, total] = await Promise.all([
    StockAdjustment.find(filter).populate(POPULATE).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    StockAdjustment.countDocuments(filter)
  ]);
  res.json({ success: true, data: rows, pagination: { page, limit, total } });
});

export const getAdjustment = handler('load the stock adjustment', async (req: Request, res: Response) => {
  const doc = await StockAdjustment.findById(paramId(req, 'Adjustment')).populate(POPULATE).lean();
  if (!doc) throw notFound('Adjustment');
  await assertStoreAccess(req.user, doc.store as any);
  res.json({ success: true, data: doc });
});

/** Reverses an opening or adjustment at its original values, with the journal. */
export const cancelAdjustment = handler('cancel the stock adjustment', async (req: Request, res: Response) => {
  const id = paramId(req, 'Adjustment');
  const reason = cancelReason(req.body);
  const existing = await StockAdjustment.findById(id).populate('store', 'project storekeeper').lean();
  if (!existing) throw notFound('Adjustment');
  await assertStoreAccess(req.user, existing.store as any);
  const needed = existing.kind === 'OPENING' ? 'inventory.manage' : 'inventory.adjust';
  if (!(await hasPermission(req.user, needed))) throw forbidden(`Cancelling this needs the ${needed} permission`);
  const items = await loadItems(existing.lines.map(l => l.item), false);

  const doc = await inTransaction(async session => {
    const adjustment = await StockAdjustment.findById(id).session(session);
    if (!adjustment || adjustment.status !== 'posted') throw conflict('Only a posted adjustment can be cancelled');
    await reverseDocumentMovements(
      adjustment.kind === 'OPENING' ? 'OPENING' : 'ADJUSTMENT', adjustment._id as Types.ObjectId, req.user._id,
      `Cancelled: ${reason}`, session, itemId => itemLabel(items.get(itemId) ?? { code: '', name: 'an item' })
    );
    if (adjustment.journalEntry) {
      const reversal = await reverseJournal(adjustment.journalEntry, req.user._id, `${adjustment.adjustmentNumber} cancelled: ${reason}`, session);
      adjustment.reversalJournalEntry = reversal._id as Types.ObjectId;
    }
    adjustment.set({ status: 'cancelled', cancelledBy: req.user._id, cancelledAt: new Date(), cancelReason: reason });
    await adjustment.save({ session });
    return adjustment;
  });

  logger.info('Stock adjustment cancelled', { userId: String(req.user._id), adjustmentId: String(doc._id) });
  res.json({ success: true, data: doc });
});
