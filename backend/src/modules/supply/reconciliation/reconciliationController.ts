import { Request, Response } from 'express';
import { Types } from 'mongoose';
import MaterialNorm from './MaterialNorm';
import { reconcile } from './reconcile';
import StockMovement from '../stock/StockMovement';
import InventoryItem from '../items/InventoryItem';
import BOQ from '../../../models/BOQ';
import Project from '../../../models/Project';
import { loadItems } from '../stock/documentHelpers';
import { assertProjectAccess } from '../shared/access';
import { badRequest, handler, lineArray, notFound, objectId, paramId, positiveNumber, queryId } from '../shared/http';
import { logger } from '../../../utils/logger';

const VIEW_ALL = ['inventory.manage', 'procurement.manage'];

const requireProject = async (req: Request) => {
  const project = queryId(req, 'project');
  if (!project) throw badRequest('project is required');
  if (!(await Project.exists({ _id: project }))) throw notFound('Project');
  await assertProjectAccess(req.user, project, VIEW_ALL);
  return project;
};

/** BOQ items of a project, flattened across its BOQ versions. */
const boqItemsOf = async (project: Types.ObjectId) => {
  const boqs = await BOQ.find({ project })
    .select('version status items._id items.itemCode items.description items.unit items.category items.actualQuantity items.plannedQuantity')
    .sort({ version: -1 })
    .lean();
  return boqs.flatMap(boq => boq.items.map((item: any) => ({
    boqId: String(boq._id),
    boqVersion: boq.version,
    boqStatus: boq.status,
    boqItemId: String(item._id),
    itemCode: item.itemCode,
    description: item.description,
    unit: item.unit,
    category: item.category,
    executedQty: item.actualQuantity || 0,
    plannedQty: item.plannedQuantity || 0
  })));
};

export const listBoqItems = handler('list BOQ items', async (req: Request, res: Response) => {
  const project = await requireProject(req);
  res.json({ success: true, data: await boqItemsOf(project) });
});

export const listNorms = handler('list material norms', async (req: Request, res: Response) => {
  const project = await requireProject(req);
  const norms = await MaterialNorm.find({ project }).populate('components.item', 'code name unit').sort({ createdAt: 1 }).lean();
  res.json({ success: true, data: norms });
});

/** Create or replace the norm for one BOQ item. */
export const saveNorm = handler('save the material norm', async (req: Request, res: Response) => {
  const body = req.body || {};
  const project = objectId(body.project, 'project');
  const boqItem = objectId(body.boqItem, 'boqItem');
  await assertProjectAccess(req.user, project, VIEW_ALL);
  const boq = await BOQ.findOne({ project, 'items._id': boqItem }).select('_id').lean();
  if (!boq) throw badRequest('That BOQ item does not belong to this project');
  const components = lineArray(body.components, 'components', 30).map((c, i) => ({
    item: objectId(c.item, `component ${i + 1} item`),
    qtyPerUnit: positiveNumber(c.qtyPerUnit, `component ${i + 1} quantity per unit`, 1e6)
  }));
  if (new Set(components.map(c => String(c.item))).size !== components.length) throw badRequest('Each item may appear once per norm');
  await loadItems(components.map(c => c.item), false);
  const norm = await MaterialNorm.findOneAndUpdate(
    { boqItem },
    { $set: { project, boq: boq._id, components, updatedBy: req.user._id }, $setOnInsert: { createdBy: req.user._id } },
    { upsert: true, new: true, runValidators: true }
  );
  logger.info('Material norm saved', { userId: String(req.user._id), normId: String(norm!._id) });
  res.json({ success: true, data: norm });
});

export const deleteNorm = handler('delete the material norm', async (req: Request, res: Response) => {
  const norm = await MaterialNorm.findById(paramId(req, 'Norm'));
  if (!norm) throw notFound('Norm');
  await assertProjectAccess(req.user, norm.project, VIEW_ALL);
  await norm.deleteOne();
  logger.info('Material norm deleted', { userId: String(req.user._id), normId: String(norm._id) });
  res.json({ success: true, message: 'Norm deleted' });
});

/** Issued (net of returns) versus expected = executed BOQ quantity x norm, per item, for one project. */
export const getReconciliation = handler('build the material reconciliation', async (req: Request, res: Response) => {
  const project = await requireProject(req);
  const [issued, norms, boqItems] = await Promise.all([
    StockMovement.aggregate([
      { $match: { project, type: { $in: ['ISSUE', 'RETURN'] } } },
      { $group: { _id: '$item', quantity: { $sum: '$quantity' }, value: { $sum: '$value' } } }
    ]),
    MaterialNorm.find({ project }).lean(),
    boqItemsOf(project)
  ]);
  const rows = reconcile(
    issued.map(r => ({ itemId: String(r._id), quantity: -r.quantity, value: -r.value })),
    norms.map(n => ({ boqItemId: String(n.boqItem), components: n.components.map(c => ({ itemId: String(c.item), qtyPerUnit: c.qtyPerUnit })) })),
    boqItems
  );
  const items = await InventoryItem.find({ _id: { $in: rows.map(r => r.itemId) } }).select('code name unit').lean();
  const byId = new Map(items.map(i => [String(i._id), i]));
  res.json({
    success: true,
    data: {
      normCount: norms.length,
      rows: rows
        .map(r => ({ ...r, item: byId.get(r.itemId) ?? null }))
        .sort((a, b) => String(a.item?.name ?? '').localeCompare(String(b.item?.name ?? '')))
    }
  });
});
