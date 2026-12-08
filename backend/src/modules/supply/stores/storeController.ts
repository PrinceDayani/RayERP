import { Request, Response } from 'express';
import InventoryStore from './InventoryStore';
import StockBalance from '../stock/StockBalance';
import StockMovement from '../stock/StockMovement';
import PurchaseOrder from '../procurement/PurchaseOrder';
import RequestForQuotation from '../procurement/RequestForQuotation';
import Project from '../../../models/Project';
import User from '../../../models/User';
import Location from '../../organization/locations/Location';
import { storeFilter, assertStoreAccess } from '../shared/access';
import { badRequest, conflict, handler, notFound, optionalObjectId, pagination, paramId, searchRegex, text } from '../shared/http';
import { logger } from '../../../utils/logger';

const CODE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;
const POPULATE = [
  { path: 'project', select: 'name jobNumber' },
  { path: 'location', select: 'name code' },
  { path: 'storekeeper', select: 'name email' }
];

const readStore = async (body: any, partial: boolean) => {
  const data: Record<string, unknown> = {};
  if (!partial || body.name !== undefined) data.name = text(body.name, 'name', 120, true);
  if (!partial || body.code !== undefined) {
    const code = text(body.code, 'code', 20, true)!.toUpperCase();
    if (!CODE.test(code)) throw badRequest('code may use letters, digits and dashes (up to 20)');
    data.code = code;
  }
  if (body.project !== undefined) {
    const project = optionalObjectId(body.project, 'project');
    if (project && !(await Project.exists({ _id: project }))) throw badRequest('Project not found');
    data.project = project ?? null;
  }
  if (body.location !== undefined) {
    const location = optionalObjectId(body.location, 'location');
    if (location && !(await Location.exists({ _id: location }))) throw badRequest('Location not found');
    data.location = location ?? null;
  }
  if (body.storekeeper !== undefined) {
    const storekeeper = optionalObjectId(body.storekeeper, 'storekeeper');
    if (storekeeper && !(await User.exists({ _id: storekeeper, status: 'active' }))) throw badRequest('Storekeeper must be an active user');
    data.storekeeper = storekeeper ?? null;
  }
  if (body.address !== undefined) data.address = text(body.address, 'address', 300) ?? '';
  if (body.active !== undefined) data.active = body.active === true;
  return data;
};

export const listStores = handler('list stores', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const conditions: Record<string, unknown>[] = [await storeFilter(req.user)];
  const q = searchRegex(req.query.q);
  if (q) conditions.push({ $or: [{ name: q }, { code: q }] });
  if (req.query.active === 'true') conditions.push({ active: true });
  if (typeof req.query.project === 'string' && /^[a-f\d]{24}$/i.test(req.query.project)) conditions.push({ project: req.query.project });
  const filter = { $and: conditions };
  const [stores, total] = await Promise.all([
    InventoryStore.find(filter).populate(POPULATE).sort({ active: -1, name: 1 }).skip(skip).limit(limit).lean(),
    InventoryStore.countDocuments(filter)
  ]);
  const values = await StockBalance.aggregate([
    { $match: { store: { $in: stores.map(s => s._id) } } },
    { $group: { _id: '$store', value: { $sum: '$value' }, items: { $sum: { $cond: [{ $gt: ['$quantity', 0] }, 1, 0] } } } }
  ]);
  const byStore = new Map(values.map(v => [String(v._id), v]));
  res.json({
    success: true,
    data: stores.map(s => ({ ...s, stockValue: byStore.get(String(s._id))?.value ?? 0, itemsInStock: byStore.get(String(s._id))?.items ?? 0 })),
    pagination: { page, limit, total }
  });
});

export const getStore = handler('load the store', async (req: Request, res: Response) => {
  const store = await InventoryStore.findById(paramId(req, 'Store')).populate(POPULATE).lean();
  if (!store) throw notFound('Store');
  await assertStoreAccess(req.user, { project: (store.project as any)?._id, storekeeper: (store.storekeeper as any)?._id });
  res.json({ success: true, data: store });
});

export const createStore = handler('create the store', async (req: Request, res: Response) => {
  const data = await readStore(req.body || {}, false);
  const store = await InventoryStore.create({ ...data, createdBy: req.user._id, updatedBy: req.user._id });
  logger.info('Store created', { userId: String(req.user._id), storeId: String(store._id) });
  res.status(201).json({ success: true, data: store });
});

export const updateStore = handler('update the store', async (req: Request, res: Response) => {
  const store = await InventoryStore.findById(paramId(req, 'Store'));
  if (!store) throw notFound('Store');
  store.set({ ...(await readStore(req.body || {}, true)), updatedBy: req.user._id });
  await store.save();
  logger.info('Store updated', { userId: String(req.user._id), storeId: String(store._id) });
  res.json({ success: true, data: store });
});

export const deleteStore = handler('delete the store', async (req: Request, res: Response) => {
  const id = paramId(req, 'Store');
  const [moved, ordered, quoted] = await Promise.all([
    StockMovement.exists({ store: id }),
    PurchaseOrder.exists({ deliveryStore: id }),
    RequestForQuotation.exists({ deliveryStore: id })
  ]);
  if (moved || ordered || quoted) throw conflict('This store has stock movements or purchase documents; mark it inactive instead');
  const result = await InventoryStore.deleteOne({ _id: id });
  if (result.deletedCount === 0) throw notFound('Store');
  logger.info('Store deleted', { userId: String(req.user._id), storeId: String(id) });
  res.json({ success: true, message: 'Store deleted' });
});
