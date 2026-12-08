import { Request } from 'express';
import { Types } from 'mongoose';
import Contact from '../../models/Contact';
import WorkOrder from '../../models/WorkOrder';
import ContractLabour, { ILabourRow, LABOUR_TRADES } from './ContractLabour';
import {
  assertProjectAccess, badRequest, conflict, handler, notFound, numberOr, objectId, oneOf, optionalObjectId, pagination,
  paramId, requiredProject, round2, sendPage, text
} from './contractsHelpers';

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** A real calendar day written YYYY-MM-DD, not in the future. */
const labourDay = (value: unknown): string => {
  const match = typeof value === 'string' ? value.match(DAY) : null;
  const date = match ? new Date(Date.UTC(+match[1], +match[2] - 1, +match[3])) : null;
  if (!match || !date || date.getUTCMonth() !== +match[2] - 1 || date.getUTCDate() !== +match[3]) {
    throw badRequest('date must be a day written YYYY-MM-DD');
  }
  if (date.getTime() > Date.now() + 24 * 3600 * 1000) throw badRequest('date cannot be in the future');
  return value as string;
};

const parseRows = (value: unknown): ILabourRow[] => {
  if (!Array.isArray(value) || value.length === 0) throw badRequest('Enter at least one trade');
  if (value.length > 20) throw badRequest('At most 20 trade rows per day');
  const seen = new Set<string>();
  return value.map((raw: any, index) => {
    if (typeof raw !== 'object' || raw === null) throw badRequest(`Row ${index + 1} is not valid`);
    const trade = oneOf(raw.trade, LABOUR_TRADES, `Row ${index + 1} trade`);
    const remarks = text(raw.remarks, `Row ${index + 1} remarks`, 200);
    // "other" may repeat with different remarks; each named trade appears once
    if (trade !== 'other') {
      if (seen.has(trade)) throw badRequest(`${trade} is entered twice`);
      seen.add(trade);
    }
    const count = numberOr(raw.count, `Row ${index + 1} count`, 0, 10000);
    if (!Number.isInteger(count)) throw badRequest(`Row ${index + 1} count must be a whole number`);
    return { trade, count, hours: numberOr(raw.hours, `Row ${index + 1} hours`, 8, 24), remarks };
  }).filter(row => row.count > 0);
};

/** The subcontractor (a Contact) and optional work order of an entry; the work order must be theirs and on this project. */
const parseParty = async (project: Types.ObjectId, body: any) => {
  const subcontractor = objectId(body.subcontractor, 'subcontractor');
  if (!(await Contact.exists({ _id: subcontractor }))) throw notFound('Subcontractor');
  const workOrder = optionalObjectId(body.workOrder, 'workOrder');
  if (workOrder && !(await WorkOrder.exists({ _id: workOrder, project, subcontractor }))) {
    throw badRequest('The work order is not this subcontractor\'s on this project');
  }
  return { subcontractor, workOrder };
};

const loadEntry = async (req: Request) => {
  const entry = await ContractLabour.findById(paramId(req, 'Labour entry'));
  if (!entry) throw notFound('Labour entry');
  await assertProjectAccess(req.user, entry.project);
  return entry;
};

export const listLabour = handler('list labour entries', async (req, res) => {
  const project = await requiredProject(req);
  const { page, limit, skip } = pagination(req);
  const filter: Record<string, unknown> = { project };
  const subcontractor = optionalObjectId(req.query.subcontractor, 'subcontractor');
  if (subcontractor) filter.subcontractor = subcontractor;
  const workOrder = optionalObjectId(req.query.workOrder, 'workOrder');
  if (workOrder) filter.workOrder = workOrder;
  const month = req.query.month;
  if (month !== undefined && month !== '') {
    if (typeof month !== 'string' || !MONTH.test(month)) throw badRequest('month must be written YYYY-MM');
    filter.date = { $gte: `${month}-01`, $lte: `${month}-31` };
  }
  const [items, total] = await Promise.all([
    ContractLabour.find(filter).sort({ date: -1 }).skip(skip).limit(limit)
      .populate([{ path: 'subcontractor', select: 'name company' }, { path: 'workOrder', select: 'woNumber title' }, { path: 'recordedBy', select: 'name email' }])
      .lean(),
    ContractLabour.countDocuments(filter)
  ]);
  sendPage(res, items, total, page, limit);
});

export const createLabour = handler('record the labour headcount', async (req, res) => {
  const body = req.body || {};
  const project = objectId(body.project, 'project');
  await assertProjectAccess(req.user, project);
  const party = await parseParty(project, body);
  const date = labourDay(body.date);
  const rows = parseRows(body.rows);
  if (!rows.length) throw badRequest('Enter a headcount above 0 for at least one trade');
  if (await ContractLabour.exists({ project, subcontractor: party.subcontractor, date })) {
    throw conflict('Labour for this subcontractor and day is already recorded; edit that entry instead');
  }
  const entry = await ContractLabour.create({
    project, ...party, date, rows, remarks: text(body.remarks, 'remarks', 500), recordedBy: req.user._id
  });
  res.status(201).json({ success: true, data: entry });
});

export const updateLabour = handler('update the labour headcount', async (req, res) => {
  const entry = await loadEntry(req);
  const body = req.body || {};
  const rows = parseRows(body.rows);
  if (!rows.length) throw badRequest('Enter a headcount above 0 for at least one trade, or delete the entry');
  entry.rows = rows;
  if (body.remarks !== undefined) entry.remarks = text(body.remarks, 'remarks', 500);
  if (body.workOrder !== undefined) {
    const party = await parseParty(entry.project as Types.ObjectId, { subcontractor: String(entry.subcontractor), workOrder: body.workOrder });
    entry.workOrder = party.workOrder;
  }
  entry.recordedBy = req.user._id;
  await entry.save();
  res.json({ success: true, data: entry });
});

export const deleteLabour = handler('delete the labour entry', async (req, res) => {
  const entry = await loadEntry(req);
  await ContractLabour.deleteOne({ _id: entry._id });
  res.json({ success: true, message: 'Labour entry deleted' });
});

/** Per subcontractor for a month: days recorded, and man-days and man-hours by trade. */
export const labourSummary = handler('summarise labour', async (req, res) => {
  const project = await requiredProject(req);
  const month = req.query.month;
  if (typeof month !== 'string' || !MONTH.test(month)) throw badRequest('month must be written YYYY-MM');
  const match: Record<string, unknown> = { project, date: { $gte: `${month}-01`, $lte: `${month}-31` } };
  const subcontractor = optionalObjectId(req.query.subcontractor, 'subcontractor');
  if (subcontractor) match.subcontractor = subcontractor;

  const rows = await ContractLabour.aggregate([
    { $match: match },
    { $unwind: '$rows' },
    {
      $group: {
        _id: { subcontractor: '$subcontractor', trade: '$rows.trade' },
        manDays: { $sum: '$rows.count' },
        manHours: { $sum: { $multiply: ['$rows.count', '$rows.hours'] } },
        days: { $addToSet: '$date' }
      }
    }
  ]);
  const ids = Array.from(new Set(rows.map(r => String(r._id.subcontractor))));
  const contacts = await Contact.find({ _id: { $in: ids } }).select('name company').lean();
  const names = new Map(contacts.map(c => [String(c._id), c]));

  const bySub = new Map<string, any>();
  for (const row of rows) {
    const key = String(row._id.subcontractor);
    const contact = names.get(key);
    const entry = bySub.get(key) ?? {
      subcontractor: { _id: key, name: contact?.name ?? 'Unknown', company: contact?.company },
      days: new Set<string>(),
      manDays: 0,
      manHours: 0,
      trades: [] as { trade: string; manDays: number; manHours: number }[]
    };
    row.days.forEach((day: string) => entry.days.add(day));
    entry.manDays += row.manDays;
    entry.manHours = round2(entry.manHours + row.manHours);
    entry.trades.push({ trade: row._id.trade, manDays: row.manDays, manHours: round2(row.manHours) });
    bySub.set(key, entry);
  }
  const data = Array.from(bySub.values())
    .map(entry => ({
      ...entry,
      days: entry.days.size,
      trades: entry.trades.sort((a: any, b: any) => LABOUR_TRADES.indexOf(a.trade) - LABOUR_TRADES.indexOf(b.trade))
    }))
    .sort((a, b) => b.manDays - a.manDays);
  res.json({ success: true, data: { month, subcontractors: data } });
});
