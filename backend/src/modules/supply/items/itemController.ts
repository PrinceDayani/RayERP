import { Request, Response } from 'express';
import InventoryItem, { ITEM_UNITS } from './InventoryItem';
import StockMovement from '../stock/StockMovement';
import PurchaseOrder from '../procurement/PurchaseOrder';
import RequestForQuotation from '../procurement/RequestForQuotation';
import MaterialNorm from '../reconciliation/MaterialNorm';
import { GST_RATES } from '../shared/gst';
import { badRequest, conflict, handler, nonNegativeNumber, notFound, oneOf, pagination, paramId, searchRegex, text } from '../shared/http';
import { logger } from '../../../utils/logger';

const CODE = /^[A-Z0-9][A-Z0-9\-_/.]{0,29}$/;
const HSN = /^\d{4,8}$/;

const readItem = (body: any, partial: boolean) => {
  const data: Record<string, unknown> = {};
  if (!partial || body.code !== undefined) {
    const code = text(body.code, 'code', 30, true)!.toUpperCase();
    if (!CODE.test(code)) throw badRequest('code may use letters, digits and - _ / . (up to 30)');
    data.code = code;
  }
  if (!partial || body.name !== undefined) data.name = text(body.name, 'name', 150, true);
  if (!partial || body.unit !== undefined) data.unit = oneOf(body.unit, ITEM_UNITS, 'unit');
  if (body.category !== undefined) data.category = text(body.category, 'category', 60) ?? '';
  if (body.hsnCode !== undefined) {
    const hsn = text(body.hsnCode, 'hsnCode', 8);
    if (hsn && !HSN.test(hsn)) throw badRequest('hsnCode must be 4 to 8 digits');
    data.hsnCode = hsn ?? '';
  }
  if (body.gstRate !== undefined) {
    const rate = Number(body.gstRate);
    if (!(GST_RATES as readonly number[]).includes(rate)) throw badRequest(`gstRate must be one of ${GST_RATES.join(', ')}`);
    data.gstRate = rate;
  }
  if (body.reorderLevel !== undefined) data.reorderLevel = nonNegativeNumber(body.reorderLevel, 'reorderLevel');
  if (body.description !== undefined) data.description = text(body.description, 'description', 500) ?? '';
  if (body.active !== undefined) data.active = body.active === true;
  return data;
};

export const listItems = handler('list items', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const filter: Record<string, unknown> = {};
  const q = searchRegex(req.query.q);
  if (q) filter.$or = [{ code: q }, { name: q }, { hsnCode: q }];
  if (typeof req.query.category === 'string' && req.query.category) filter.category = req.query.category.slice(0, 60);
  if (req.query.active === 'true') filter.active = true;
  if (req.query.active === 'false') filter.active = false;
  const [items, total] = await Promise.all([
    InventoryItem.find(filter).sort({ name: 1 }).skip(skip).limit(limit).lean(),
    InventoryItem.countDocuments(filter)
  ]);
  res.json({ success: true, data: items, pagination: { page, limit, total } });
});

export const listItemCategories = handler('list item categories', async (_req: Request, res: Response) => {
  const categories = (await InventoryItem.distinct('category')).filter(Boolean).sort();
  res.json({ success: true, data: categories });
});

export const getItem = handler('load the item', async (req: Request, res: Response) => {
  const item = await InventoryItem.findById(paramId(req, 'Item')).lean();
  if (!item) throw notFound('Item');
  res.json({ success: true, data: item });
});

export const createItem = handler('create the item', async (req: Request, res: Response) => {
  const data = readItem(req.body || {}, false);
  const item = await InventoryItem.create({ ...data, createdBy: req.user._id, updatedBy: req.user._id });
  logger.info('Inventory item created', { userId: String(req.user._id), itemId: String(item._id) });
  res.status(201).json({ success: true, data: item });
});

export const updateItem = handler('update the item', async (req: Request, res: Response) => {
  const id = paramId(req, 'Item');
  const data = readItem(req.body || {}, true);
  const item = await InventoryItem.findById(id);
  if (!item) throw notFound('Item');
  if (data.unit && data.unit !== item.unit && (await StockMovement.exists({ item: id }))) {
    throw conflict('The unit cannot change once the item has stock movements');
  }
  item.set({ ...data, updatedBy: req.user._id });
  await item.save();
  logger.info('Inventory item updated', { userId: String(req.user._id), itemId: String(item._id) });
  res.json({ success: true, data: item });
});

export const deleteItem = handler('delete the item', async (req: Request, res: Response) => {
  const id = paramId(req, 'Item');
  const [moved, ordered, quoted, normed] = await Promise.all([
    StockMovement.exists({ item: id }),
    PurchaseOrder.exists({ 'lines.item': id }),
    RequestForQuotation.exists({ 'lines.item': id }),
    MaterialNorm.exists({ 'components.item': id })
  ]);
  if (moved || ordered || quoted || normed) {
    throw conflict('This item is used in stock, RFQs, purchase orders or norms; mark it inactive instead');
  }
  const result = await InventoryItem.deleteOne({ _id: id });
  if (result.deletedCount === 0) throw notFound('Item');
  logger.info('Inventory item deleted', { userId: String(req.user._id), itemId: String(id) });
  res.json({ success: true, message: 'Item deleted' });
});
