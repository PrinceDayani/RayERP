import { Request, Response } from 'express';
import { Types } from 'mongoose';
import StockBalance from '../stock/StockBalance';
import StockMovement, { MOVEMENT_TYPES } from '../stock/StockMovement';
import StockTransfer from '../stock/StockTransfer';
import InventoryItem from '../items/InventoryItem';
import InventoryStore from '../stores/InventoryStore';
import PurchaseOrder from '../procurement/PurchaseOrder';
import RequestForQuotation from '../procurement/RequestForQuotation';
import MaterialRequest from '../../../models/MaterialRequest';
import { projectFilter, projectScope, storeCondition, storeFilter } from '../shared/access';
import { badRequest, handler, optionalDate, pagination, queryEnum, queryId, searchRegex } from '../shared/http';
import { hasAnyPermission, hasPermission } from '../../../utils/effectivePermissions';

/** Quantity, value and average cost per store and item, flagged when at or below the item's reorder level. */
export const stockSummary = handler('build the stock summary', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const match: Record<string, unknown> = {};
  const store = await storeCondition(req.user, queryId(req, 'store'));
  if (store) match.store = store;
  if (req.query.includeZero !== 'true') match.$or = [{ quantity: { $gt: 0 } }, { value: { $ne: 0 } }];

  const itemMatch: Record<string, unknown> = {};
  const q = searchRegex(req.query.q);
  if (q) itemMatch.$or = [{ 'item.code': q }, { 'item.name': q }];
  if (typeof req.query.category === 'string' && req.query.category) itemMatch['item.category'] = req.query.category.slice(0, 60);

  const [result] = await StockBalance.aggregate([
    { $match: match },
    { $lookup: { from: InventoryItem.collection.name, localField: 'item', foreignField: '_id', as: 'item' } },
    { $unwind: '$item' },
    { $match: itemMatch },
    { $addFields: { belowReorder: { $and: [{ $gt: ['$item.reorderLevel', 0] }, { $lte: ['$quantity', '$item.reorderLevel'] }] } } },
    ...(req.query.belowReorder === 'true' ? [{ $match: { belowReorder: true } }] : []),
    { $lookup: { from: InventoryStore.collection.name, localField: 'store', foreignField: '_id', as: 'store' } },
    { $unwind: '$store' },
    {
      $facet: {
        rows: [{ $sort: { 'store.name': 1, 'item.name': 1 } }, { $skip: skip }, { $limit: limit }, { $project: { quantity: 1, value: 1, avgCost: 1, lastMovementAt: 1, belowReorder: 1, 'item._id': 1, 'item.code': 1, 'item.name': 1, 'item.unit': 1, 'item.category': 1, 'item.reorderLevel': 1, 'store._id': 1, 'store.name': 1, 'store.code': 1 } }],
        totals: [{ $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$value' }, belowReorder: { $sum: { $cond: ['$belowReorder', 1, 0] } } } }]
      }
    }
  ]);
  const totals = result?.totals?.[0] ?? { count: 0, value: 0, belowReorder: 0 };
  res.json({
    success: true,
    data: result?.rows ?? [],
    totals: { value: Math.round(totals.value * 100) / 100, belowReorder: totals.belowReorder },
    pagination: { page, limit, total: totals.count }
  });
});

/** Movements of one item, oldest first, with the store balance after each. */
export const itemLedger = handler('build the item ledger', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const item = queryId(req, 'item');
  if (!item) throw badRequest('item is required');
  const filter: Record<string, unknown> = { item };
  const store = await storeCondition(req.user, queryId(req, 'store'));
  if (store) filter.store = store;
  const type = queryEnum(req, 'type', MOVEMENT_TYPES);
  if (type) filter.type = type;
  const from = optionalDate(req.query.from, 'from');
  const to = optionalDate(req.query.to, 'to');
  if (from || to) {
    const range: Record<string, Date> = {};
    if (from) range.$gte = from;
    if (to) range.$lte = new Date(to.getTime() + 24 * 3600 * 1000 - 1);
    filter.date = range;
  }
  const [rows, total, itemDoc, balances] = await Promise.all([
    StockMovement.find(filter)
      .populate([{ path: 'store', select: 'name code' }, { path: 'project', select: 'name jobNumber' }, { path: 'createdBy', select: 'name' }])
      .sort({ date: 1, createdAt: 1, seq: 1 }).skip(skip).limit(limit).lean(),
    StockMovement.countDocuments(filter),
    InventoryItem.findById(item).select('code name unit reorderLevel').lean(),
    StockBalance.find({ item, ...(store ? { store } : {}) }).populate('store', 'name code').select('store quantity value avgCost').lean()
  ]);
  res.json({ success: true, data: rows, item: itemDoc, balances, pagination: { page, limit, total } });
});

/** POs awaiting approval (type=approval) or with goods still due against them (type=receipt). */
export const pendingPurchaseOrders = handler('list pending purchase orders', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const type = queryEnum(req, 'type', ['approval', 'receipt'] as const) ?? 'receipt';
  const scope = await projectScope(req.user, ['procurement.manage', 'procurement.approve', 'inventory.manage']);
  const filter: Record<string, unknown> = {
    ...projectFilter(scope, 'project', true),
    status: type === 'approval' ? 'submitted' : { $in: ['approved', 'partially_received'] }
  };
  const store = queryId(req, 'store');
  if (store) filter.deliveryStore = store;
  const [rows, total] = await Promise.all([
    PurchaseOrder.find(filter)
      .select('poNumber poDate vendorName project deliveryStore expectedDelivery status grandTotal lines createdBy submittedAt')
      .populate([{ path: 'project', select: 'name jobNumber' }, { path: 'deliveryStore', select: 'name code' }, { path: 'lines.item', select: 'code name unit' }, { path: 'createdBy', select: 'name' }])
      .sort(type === 'approval' ? { submittedAt: 1 } : { expectedDelivery: 1, poDate: 1 })
      .skip(skip).limit(limit).lean(),
    PurchaseOrder.countDocuments(filter)
  ]);
  const today = new Date();
  res.json({
    success: true,
    data: rows.map(po => ({
      ...po,
      overdue: type === 'receipt' && !!po.expectedDelivery && new Date(po.expectedDelivery) < today,
      lines: po.lines.map(line => ({
        _id: line._id, item: line.item, unit: line.unit, quantity: line.quantity, receivedQty: line.receivedQty,
        pendingQty: Math.max(0, Math.round((line.quantity - line.receivedQty) * 1000) / 1000),
        pendingValue: Math.round(Math.max(0, line.quantity - line.receivedQty) * line.rate * 100) / 100
      })).filter(line => type === 'approval' || line.pendingQty > 0)
    })),
    pagination: { page, limit, total }
  });
});

/** Counts for the supply landing page; each block only for users who can see it. */
export const supplySummary = handler('load the supply summary', async (req: Request, res: Response) => {
  const user = req.user;
  const [canInventory, canProcurement, canRequest] = await Promise.all([
    hasAnyPermission(user, ['inventory.view', 'inventory.manage', 'inventory.receive', 'inventory.issue', 'inventory.transfer', 'inventory.adjust']),
    hasAnyPermission(user, ['procurement.view', 'procurement.manage', 'procurement.approve']),
    hasPermission(user, 'procurement.request')
  ]);
  const data: Record<string, unknown> = {};

  if (canInventory) {
    const visibleStores = await storeFilter(user);
    const storeIds: Types.ObjectId[] | undefined = Object.keys(visibleStores).length ? await InventoryStore.find(visibleStores).distinct('_id') : undefined;
    const storeMatch = storeIds ? { store: { $in: storeIds } } : {};
    const [items, stores, value, below, inTransit] = await Promise.all([
      InventoryItem.countDocuments({ active: true }),
      InventoryStore.countDocuments({ ...visibleStores, active: true }),
      StockBalance.aggregate([{ $match: storeMatch }, { $group: { _id: null, value: { $sum: '$value' } } }]),
      StockBalance.aggregate([
        { $match: storeMatch },
        { $lookup: { from: InventoryItem.collection.name, localField: 'item', foreignField: '_id', as: 'item' } },
        { $unwind: '$item' },
        { $match: { $expr: { $and: [{ $gt: ['$item.reorderLevel', 0] }, { $lte: ['$quantity', '$item.reorderLevel'] }] } } },
        { $count: 'n' }
      ]),
      StockTransfer.countDocuments({ status: 'in_transit', ...(storeIds ? { $or: [{ fromStore: { $in: storeIds } }, { toStore: { $in: storeIds } }] } : {}) })
    ]);
    Object.assign(data, {
      items,
      stores,
      stockValue: Math.round((value[0]?.value ?? 0) * 100) / 100,
      belowReorder: below[0]?.n ?? 0,
      transfersInTransit: inTransit
    });
  }

  if (canProcurement) {
    const scope = await projectScope(user, ['procurement.manage', 'procurement.approve']);
    const scoped = projectFilter(scope, 'project', true);
    const mrScope = scope === 'all' ? {} : { $or: [{ project: { $in: scope } }, { project: null }, { requestedBy: user._id }] };
    const [mrPending, mrApproved, rfqsOpen, posAwaitingApproval, posAwaitingReceipt] = await Promise.all([
      MaterialRequest.countDocuments({ ...mrScope, status: 'pending' }),
      MaterialRequest.countDocuments({ ...mrScope, status: 'approved' }),
      RequestForQuotation.countDocuments({ ...scoped, status: { $in: ['draft', 'sent', 'quoted'] } }),
      PurchaseOrder.countDocuments({ ...scoped, status: 'submitted' }),
      PurchaseOrder.countDocuments({ ...scoped, status: { $in: ['approved', 'partially_received'] } })
    ]);
    Object.assign(data, { materialRequestsPending: mrPending, materialRequestsApproved: mrApproved, rfqsOpen, posAwaitingApproval, posAwaitingReceipt });
  } else if (canRequest) {
    // Requesters see their own material requests only
    const [mrPending, mrApproved] = await Promise.all([
      MaterialRequest.countDocuments({ requestedBy: user._id, status: 'pending' }),
      MaterialRequest.countDocuments({ requestedBy: user._id, status: 'approved' })
    ]);
    Object.assign(data, { materialRequestsPending: mrPending, materialRequestsApproved: mrApproved });
  }

  res.json({ success: true, data });
});
