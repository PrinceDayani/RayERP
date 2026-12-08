import { Request, Response } from 'express';
import mongoose from 'mongoose';
import PpeIssue, { PPE_ITEMS } from './PpeIssue';
import Employee from '../../hr/employees/Employee';
import { logger } from '../../../utils/logger';
import { assertProjectAccess, projectFilter, requireProject } from '../../quality/shared/access';
import {
  badRequest,
  day,
  dayRange,
  handle,
  notFound,
  num,
  objectId,
  oneOf,
  optionalObjectId,
  optionalOneOf,
  pageOf,
  paged,
  paramId,
  queryString,
  text
} from '../../quality/shared/http';

const MANAGE = 'safety.manage';

const POPULATE = [
  { path: 'employee', select: 'employeeId firstName lastName' },
  { path: 'project', select: 'name' },
  { path: 'issuedBy', select: 'name' }
];

const readIssue = async (req: Request, partial: boolean) => {
  const body = req.body || {};
  const data: Record<string, unknown> = {};
  if (!partial || body.employee !== undefined) {
    const employee = objectId(body.employee, 'employee');
    if (!(await Employee.exists({ _id: employee }))) throw badRequest('Employee not found');
    data.employee = employee;
  }
  if (!partial || body.item !== undefined) data.item = oneOf(body.item, PPE_ITEMS, 'item');
  if (body.itemDescription !== undefined) data.itemDescription = text(body.itemDescription, 'itemDescription', 120) || undefined;
  if (!partial || body.quantity !== undefined) data.quantity = num(body.quantity, 'quantity', { min: 1, max: 1000, integer: true, required: true });
  if (body.size !== undefined) data.size = text(body.size, 'size', 20) || undefined;
  if (!partial || body.issueDate !== undefined) {
    const issueDate = day(body.issueDate, 'issueDate', true)!;
    if (issueDate.getTime() > Date.now()) throw badRequest('issueDate cannot be in the future');
    data.issueDate = issueDate;
  }
  if (body.project !== undefined) {
    const project = optionalObjectId(body.project, 'project');
    if (project) await requireProject(req.user, project, MANAGE);
    data.project = project;
  }
  if (body.remarks !== undefined) data.remarks = text(body.remarks, 'remarks', 500) || undefined;
  return data;
};

// ?employee ?item ?project ?from ?to (issue day). Entries without a project are listed for safety managers only.
export const listPpeIssues = handle('load the PPE register', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = {
    ...(await projectFilter(req.user, MANAGE, queryString(req, 'project'))),
    ...dayRange(req, 'issueDate')
  };
  const employee = optionalObjectId(queryString(req, 'employee'), 'employee');
  if (employee) filter.employee = new mongoose.Types.ObjectId(employee);
  const item = optionalOneOf(queryString(req, 'item'), PPE_ITEMS, 'item');
  if (item) filter.item = item;
  const [data, total] = await Promise.all([
    PpeIssue.find(filter).populate(POPULATE).sort({ issueDate: -1, createdAt: -1 }).skip(page.skip).limit(page.limit).lean(),
    PpeIssue.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const createPpeIssue = handle('record the PPE issue', async (req: Request, res: Response) => {
  const data = await readIssue(req, false);
  if (data.item === 'other' && !data.itemDescription) throw badRequest('Describe the item');
  const issue = await PpeIssue.create({ ...data, issuedBy: req.user._id });
  logger.info('PPE issued', { issueId: String(issue._id), userId: String(req.user._id) });
  await issue.populate(POPULATE);
  res.status(201).json({ success: true, data: issue });
});

// Corrections to an entry.
export const updatePpeIssue = handle('update the PPE issue', async (req: Request, res: Response) => {
  const issue = await PpeIssue.findById(paramId(req));
  if (!issue) throw notFound('PPE issue not found');
  await assertProjectAccess(req.user, issue.project, MANAGE);
  issue.set(await readIssue(req, true));
  if (issue.item === 'other' && !issue.itemDescription) throw badRequest('Describe the item');
  await issue.save();
  await issue.populate(POPULATE);
  res.json({ success: true, data: issue });
});
