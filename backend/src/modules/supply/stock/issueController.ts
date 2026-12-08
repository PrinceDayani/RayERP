import { Request, Response } from 'express';
import { Types } from 'mongoose';
import MaterialIssue from './MaterialIssue';
import { netIssued, postMovement, reverseDocumentMovements } from './stockService';
import { roundMoney, roundQty } from './valuation';
import { cancelReason, itemLabel, loadActiveStore, loadItems, postIfValued } from './documentHelpers';
import Project from '../../../models/Project';
import BOQ from '../../../models/BOQ';
import { assertProjectAccess, inTransaction, projectFilter, projectScope } from '../shared/access';
import {
  badRequest, businessDate, conflict, handler, lineArray, notFound, objectId, optionalObjectId,
  pagination, paramId, positiveNumber, queryEnum, queryId, text
} from '../shared/http';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { reverseJournal } from '../../../utils/glPosting';
import { logger } from '../../../utils/logger';

const POPULATE = [
  { path: 'store', select: 'name code' },
  { path: 'project', select: 'name jobNumber' },
  { path: 'lines.item', select: 'code name unit' },
  { path: 'createdBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' }
];

const readHeader = async (req: Request) => {
  const body = req.body || {};
  const store = await loadActiveStore(objectId(body.store, 'store'), req.user);
  const project = objectId(body.project, 'project');
  if (!(await Project.exists({ _id: project }))) throw badRequest('Project not found');
  await assertProjectAccess(req.user, project, 'inventory.manage');
  return {
    store,
    project,
    date: businessDate(body.date, 'date')!,
    issuedTo: text(body.issuedTo, 'issuedTo', 120),
    remarks: text(body.remarks, 'remarks', 500)
  };
};

/** Issue to project work: stock leaves the store at average cost; Dr Material Consumption (project), Cr Inventory. */
export const createIssue = handler('post the material issue', async (req: Request, res: Response) => {
  const header = await readHeader(req);
  const lines = lineArray(req.body.lines, 'lines').map((line, i) => ({
    item: objectId(line.item, `line ${i + 1} item`),
    quantity: positiveNumber(line.quantity, `line ${i + 1} quantity`),
    boqItem: optionalObjectId(line.boqItem, `line ${i + 1} BOQ item`),
    activity: text(line.activity, `line ${i + 1} activity`, 200)
  }));
  const boqItemIds = lines.map(l => l.boqItem).filter((id): id is Types.ObjectId => !!id);
  if (boqItemIds.length) {
    const boqs = await BOQ.find({ project: header.project, 'items._id': { $in: boqItemIds } }).select('items._id').lean();
    const known = new Set(boqs.flatMap(b => b.items.map((i: any) => String(i._id))));
    if (boqItemIds.some(id => !known.has(String(id)))) throw badRequest('A BOQ item does not belong to this project');
  }
  const items = await loadItems(lines.map(l => l.item));

  const issue = await inTransaction(async session => {
    const issueNumber = await generateDocumentNumber('MIS', session);
    const doc = new MaterialIssue({ issueNumber, kind: 'ISSUE', ...header, store: header.store._id, lines: [], createdBy: req.user._id });
    for (const line of lines) {
      const movement = await postMovement({
        store: header.store._id as Types.ObjectId, item: line.item, itemLabel: itemLabel(items.get(String(line.item))!),
        type: 'ISSUE', quantity: line.quantity, date: header.date,
        sourceType: 'ISSUE', sourceId: doc._id as Types.ObjectId, sourceNumber: issueNumber,
        project: header.project, boqItem: line.boqItem, activity: line.activity, createdBy: req.user._id
      }, session);
      doc.lines.push({ item: line.item, quantity: -movement.quantity, rate: movement.rate, value: -movement.value, boqItem: line.boqItem, activity: line.activity });
    }
    doc.totalValue = roundMoney(doc.lines.reduce((sum, l) => sum + l.value, 0));
    doc.journalEntry = await postIfValued({
      date: header.date,
      description: `Material issue ${issueNumber} from ${header.store.name}`,
      reference: issueNumber,
      sourceId: doc._id as Types.ObjectId,
      createdBy: req.user._id,
      lines: [
        ...doc.lines.map(l => ({
          account: 'MATERIAL_CONSUMPTION' as const, debit: l.value, project: header.project,
          description: `${itemLabel(items.get(String(l.item))!)} x ${l.quantity}`
        })),
        { account: 'INVENTORY' as const, credit: doc.totalValue, project: header.project, description: `Issued from ${header.store.name}` }
      ]
    }, session);
    await doc.save({ session });
    return doc;
  });

  logger.info('Material issued', { userId: String(req.user._id), issueId: String(issue._id) });
  res.status(201).json({ success: true, data: issue });
});

/** Site return to store, valued at the average rate the project was issued the item at; reverses the consumption. */
export const createReturn = handler('post the material return', async (req: Request, res: Response) => {
  const header = await readHeader(req);
  const lines = lineArray(req.body.lines, 'lines').map((line, i) => ({
    item: objectId(line.item, `line ${i + 1} item`),
    quantity: positiveNumber(line.quantity, `line ${i + 1} quantity`)
  }));
  if (new Set(lines.map(l => String(l.item))).size !== lines.length) throw badRequest('Each item may appear only once per document');
  const items = await loadItems(lines.map(l => l.item), false);

  const doc = await inTransaction(async session => {
    const issued = await netIssued(header.store._id as Types.ObjectId, header.project, lines.map(l => l.item), session);
    const issueNumber = await generateDocumentNumber('MRN', session);
    const ret = new MaterialIssue({ issueNumber, kind: 'RETURN', ...header, store: header.store._id, lines: [], createdBy: req.user._id });
    for (const line of lines) {
      const label = itemLabel(items.get(String(line.item))!);
      const net = issued.get(String(line.item));
      const qty = roundQty(line.quantity);
      if (!net || net.quantity + 0.0005 < qty) {
        throw badRequest(`Only ${net ? roundQty(net.quantity) : 0} of ${label} has been issued to this project from ${header.store.name}`);
      }
      const value = Math.abs(net.quantity - qty) <= 0.0005 ? roundMoney(net.value) : roundMoney((qty * net.value) / net.quantity);
      const movement = await postMovement({
        store: header.store._id as Types.ObjectId, item: line.item, itemLabel: label,
        type: 'RETURN', quantity: qty, rate: value / qty, date: header.date,
        sourceType: 'RETURN', sourceId: ret._id as Types.ObjectId, sourceNumber: issueNumber,
        project: header.project, createdBy: req.user._id
      }, session);
      ret.lines.push({ item: line.item, quantity: movement.quantity, rate: movement.rate, value: movement.value });
    }
    ret.totalValue = roundMoney(ret.lines.reduce((sum, l) => sum + l.value, 0));
    ret.journalEntry = await postIfValued({
      date: header.date,
      description: `Material return ${issueNumber} to ${header.store.name}`,
      reference: issueNumber,
      sourceId: ret._id as Types.ObjectId,
      createdBy: req.user._id,
      lines: [
        { account: 'INVENTORY' as const, debit: ret.totalValue, project: header.project, description: `Returned to ${header.store.name}` },
        ...ret.lines.map(l => ({
          account: 'MATERIAL_CONSUMPTION' as const, credit: l.value, project: header.project,
          description: `${itemLabel(items.get(String(l.item))!)} x ${l.quantity} returned`
        }))
      ]
    }, session);
    await ret.save({ session });
    return ret;
  });

  logger.info('Material returned', { userId: String(req.user._id), returnId: String(doc._id) });
  res.status(201).json({ success: true, data: doc });
});

export const listIssues = handler('list material issues', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const scope = await projectScope(req.user, 'inventory.manage');
  const filter: Record<string, unknown> = { ...projectFilter(scope) };
  const kind = queryEnum(req, 'kind', ['ISSUE', 'RETURN'] as const);
  if (kind) filter.kind = kind;
  const project = queryId(req, 'project');
  if (project) filter.project = scope === 'all' || scope.some(id => String(id) === String(project)) ? project : { $in: [] };
  const store = queryId(req, 'store');
  if (store) filter.store = store;
  const [rows, total] = await Promise.all([
    MaterialIssue.find(filter).populate(POPULATE).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    MaterialIssue.countDocuments(filter)
  ]);
  res.json({ success: true, data: rows, pagination: { page, limit, total } });
});

export const getIssue = handler('load the material issue', async (req: Request, res: Response) => {
  const doc = await MaterialIssue.findById(paramId(req, 'Issue')).populate(POPULATE).lean();
  if (!doc) throw notFound('Issue');
  await assertProjectAccess(req.user, (doc.project as any)?._id, 'inventory.manage');
  res.json({ success: true, data: doc });
});

/** Undoes an issue or a return at its original values, with the journal. */
export const cancelIssue = handler('cancel the material document', async (req: Request, res: Response) => {
  const id = paramId(req, 'Issue');
  const reason = cancelReason(req.body);
  const existing = await MaterialIssue.findById(id).lean();
  if (!existing) throw notFound('Issue');
  await assertProjectAccess(req.user, existing.project, 'inventory.manage');
  const items = await loadItems(existing.lines.map(l => l.item), false);

  const doc = await inTransaction(async session => {
    const issue = await MaterialIssue.findById(id).session(session);
    if (!issue || issue.status !== 'posted') throw conflict('Only a posted document can be cancelled');
    await reverseDocumentMovements(
      issue.kind, issue._id as Types.ObjectId, req.user._id, `Cancelled: ${reason}`, session,
      itemId => itemLabel(items.get(itemId) ?? { code: '', name: 'an item' })
    );
    if (issue.journalEntry) {
      const reversal = await reverseJournal(issue.journalEntry, req.user._id, `${issue.issueNumber} cancelled: ${reason}`, session);
      issue.reversalJournalEntry = reversal._id as Types.ObjectId;
    }
    issue.set({ status: 'cancelled', cancelledBy: req.user._id, cancelledAt: new Date(), cancelReason: reason });
    await issue.save({ session });
    return issue;
  });

  logger.info('Material document cancelled', { userId: String(req.user._id), issueId: String(doc._id) });
  res.json({ success: true, data: doc });
});
