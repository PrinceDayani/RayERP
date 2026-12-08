import { Request, Response } from 'express';
import { ClientSession } from 'mongoose';
import Equipment from './Equipment';
import EquipmentLog, { IEquipmentLog, LOG_STATUSES } from './EquipmentLog';
import Employee from '../hr/employees/Employee';
import { postJournal, reverseJournal } from '../../utils/glPosting';
import { isAdmin } from '../../utils/effectivePermissions';
import { logger } from '../../utils/logger';
import {
  PlantError, assertProjectAccess, canManage, deploymentOn, fail, inTransaction, isDay, isId, pageParams,
  postingDate, projectFilter, projectScope, readAmount, readText, round2, sendPage, today
} from './plantHelpers';

const EDITABLE = [
  'project', 'date', 'meterStart', 'meterEnd', 'workingHours', 'idleHours', 'breakdownHours',
  'fuelLitres', 'fuelCost', 'operatorEmployee', 'operatorName', 'remarks'
] as const;

/**
 * Validates a complete log (a new one, or an existing one with the edits applied) and returns the
 * fields to store: the deployment covering the day, derived working hours or distance, and the
 * operator. The project must match a deployment of the machine on that date.
 */
const resolveLog = async (input: Record<string, any>, user: any) => {
  if (!isId(String(input.equipment))) throw new PlantError(400, 'Choose a machine');
  if (!isId(String(input.project))) throw new PlantError(400, 'Choose a project');
  if (!isDay(input.date)) throw new PlantError(400, 'date is required (YYYY-MM-DD)');
  if (input.date > today()) throw new PlantError(400, 'A log cannot be dated in the future');

  const equipment = await Equipment.findById(input.equipment).select('code meterType status').lean();
  if (!equipment) throw new PlantError(404, 'Equipment not found');
  if (equipment.status === 'disposed') throw new PlantError(409, 'The machine has been disposed of');
  await assertProjectAccess(user, input.project);
  const deployment = await deploymentOn(equipment._id, input.date, undefined, input.project);
  if (!deployment) throw new PlantError(400, `No deployment of ${equipment.code} to this project covers ${input.date}`);

  const numbers: Record<string, number> = {};
  for (const [field, label, max] of [
    ['meterStart', 'meter start', 1e8], ['meterEnd', 'meter end', 1e8], ['idleHours', 'idle hours', 24],
    ['breakdownHours', 'breakdown hours', 24], ['fuelLitres', 'fuel issued', 100000], ['fuelCost', 'fuel cost', 1e8]
  ] as const) {
    const { value, error } = readAmount(input[field], label, max);
    if (error) throw new PlantError(400, error);
    numbers[field] = value ?? 0;
  }
  if (input.meterStart === undefined || input.meterStart === null || input.meterStart === '' ||
      input.meterEnd === undefined || input.meterEnd === null || input.meterEnd === '') {
    throw new PlantError(400, 'Meter start and end readings are required');
  }
  if (numbers.meterEnd < numbers.meterStart) throw new PlantError(400, 'The closing meter reading is below the opening reading');

  const run = round2(numbers.meterEnd - numbers.meterStart);
  let workingHours: number;
  let distanceKm: number | undefined;
  if (equipment.meterType === 'hours') {
    workingHours = run;
    if (workingHours > 24) throw new PlantError(400, `The hour meter moved ${workingHours} hours in one day`);
  } else {
    distanceKm = run;
    const { value, error } = readAmount(input.workingHours, 'working hours', 24);
    if (error) throw new PlantError(400, error);
    if (value === undefined) throw new PlantError(400, 'Working hours are required for odometer equipment');
    workingHours = round2(value);
  }
  if (workingHours + numbers.idleHours + numbers.breakdownHours > 24) {
    throw new PlantError(400, 'Working, idle and breakdown hours add up to more than 24');
  }

  let operatorEmployee = null;
  if (input.operatorEmployee) {
    if (!isId(String(input.operatorEmployee))) throw new PlantError(400, 'Invalid operator');
    const employee = await Employee.findById(input.operatorEmployee).select('firstName lastName').lean();
    if (!employee) throw new PlantError(400, 'Operator not found');
    operatorEmployee = employee._id;
  }
  const operatorName = readText(input.operatorName, 100);

  return {
    equipment: equipment._id,
    deployment: deployment._id,
    project: deployment.project,
    date: input.date,
    meterUnit: equipment.meterType,
    meterStart: numbers.meterStart,
    meterEnd: numbers.meterEnd,
    workingHours,
    distanceKm,
    idleHours: round2(numbers.idleHours),
    breakdownHours: round2(numbers.breakdownHours),
    fuelLitres: round2(numbers.fuelLitres),
    fuelCost: round2(numbers.fuelCost),
    operator: { employee: operatorEmployee, name: operatorName },
    remarks: readText(input.remarks, 500)
  };
};

const duplicateDay = (error: any) => error?.code === 11000;

const populateLog = (query: any) =>
  query
    .populate('equipment', 'code name meterType')
    .populate('project', 'name')
    .populate('operator.employee', 'employeeId firstName lastName')
    .populate('createdBy', 'name email')
    .populate('approvedBy', 'name email')
    .populate('rejectedBy', 'name email');

export const listLogs = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req);
    const filter: Record<string, unknown> = {};
    const project = projectFilter(await projectScope(req.user), req.query.project);
    if (project) filter.project = project;
    const { equipment, status, from, to, mine } = req.query;
    if (equipment) {
      if (!isId(equipment)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
      filter.equipment = equipment;
    }
    if (status) {
      if (!LOG_STATUSES.includes(status as any)) return res.status(400).json({ success: false, message: 'Unknown status' });
      filter.status = status;
    }
    if (from || to) {
      if ((from && !isDay(from)) || (to && !isDay(to))) return res.status(400).json({ success: false, message: 'Dates must be YYYY-MM-DD' });
      filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    }
    if (mine === 'true') filter.createdBy = req.user!._id;
    const [items, total] = await Promise.all([
      populateLog(EquipmentLog.find(filter)).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      EquipmentLog.countDocuments(filter)
    ]);
    sendPage(res, items, total, page, limit);
  } catch (error) {
    fail(res, error, 'Error fetching daily logs');
  }
};

export const createLog = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const input: Record<string, unknown> = { equipment: body.equipment };
    EDITABLE.forEach(field => (input[field] = body[field]));
    const fields = await resolveLog(input, req.user);
    const log = await EquipmentLog.create({ ...fields, status: 'submitted', createdBy: req.user!._id, updatedBy: req.user!._id });
    logger.info('Equipment log submitted', { userId: String(req.user!._id), logId: String(log._id), equipmentId: String(fields.equipment), date: fields.date });
    res.status(201).json({ success: true, data: log });
  } catch (error) {
    if (duplicateDay(error)) return res.status(409).json({ success: false, message: 'This machine already has a log for that day' });
    fail(res, error, 'Error saving the daily log');
  }
};

// The author or an equipment manager may edit or delete a log until it is approved.
const loadOwnLog = async (req: Request): Promise<IEquipmentLog> => {
  if (!isId(req.params.id)) throw new PlantError(400, 'Invalid log id');
  const log = await EquipmentLog.findById(req.params.id);
  if (!log) throw new PlantError(404, 'Log not found');
  if (String(log.createdBy) !== String(req.user!._id) && !(await canManage(req.user))) {
    throw new PlantError(403, 'Only the person who entered the log or an equipment manager can change it');
  }
  if (log.status === 'approved') throw new PlantError(409, 'An approved log cannot be changed; ask an approver to reopen it');
  return log;
};

export const updateLog = async (req: Request, res: Response) => {
  try {
    const log = await loadOwnLog(req);
    const body = req.body || {};
    const input: Record<string, unknown> = {
      equipment: log.equipment,
      project: log.project,
      date: log.date,
      meterStart: log.meterStart,
      meterEnd: log.meterEnd,
      workingHours: log.workingHours,
      idleHours: log.idleHours,
      breakdownHours: log.breakdownHours,
      fuelLitres: log.fuelLitres,
      fuelCost: log.fuelCost,
      operatorEmployee: log.operator?.employee,
      operatorName: log.operator?.name,
      remarks: log.remarks
    };
    EDITABLE.forEach(field => {
      if (body[field] !== undefined) input[field] = body[field];
    });
    const fields = await resolveLog(input, req.user);
    log.set({
      ...fields,
      status: 'submitted',
      updatedBy: req.user!._id,
      rejectedBy: undefined,
      rejectedAt: undefined,
      rejectionReason: undefined
    });
    await log.save();
    logger.info('Equipment log updated', { userId: String(req.user!._id), logId: String(log._id) });
    res.json({ success: true, data: log });
  } catch (error) {
    if (duplicateDay(error)) return res.status(409).json({ success: false, message: 'This machine already has a log for that day' });
    fail(res, error, 'Error updating the daily log', { logId: req.params.id });
  }
};

export const deleteLog = async (req: Request, res: Response) => {
  try {
    const log = await loadOwnLog(req);
    await log.deleteOne();
    logger.info('Equipment log deleted', { userId: String(req.user!._id), logId: String(log._id) });
    res.json({ success: true, message: 'Log deleted' });
  } catch (error) {
    fail(res, error, 'Error deleting the daily log', { logId: req.params.id });
  }
};

/**
 * Fuel issued at site is booked against the project when its log is approved:
 * Dr Fuel and Lubricants, Cr Site Expenses, both tagged with the project. Site fuel is bought
 * from the site's imprest (petty cash), which is already booked to Site Expenses when the cash is
 * spent, so the simplest honest entry reclassifies that cost to fuel rather than inventing a
 * second payable. Posting per approved log covers owned and hired machines alike and can never
 * post the same fuel twice; hire bills therefore carry no fuel.
 */
const postFuel = async (log: IEquipmentLog, code: string, userId: unknown, session: ClientSession) => {
  if (!(log.fuelCost > 0)) return null;
  const entry = await postJournal({
    date: postingDate(log.date),
    description: `Fuel issued to ${code} on ${log.date}: ${log.fuelLitres} L`,
    reference: `${code}/${log.date}`,
    sourceType: 'VOUCHER',
    sourceId: log._id as any,
    createdBy: userId as any,
    session,
    lines: [
      { account: 'FUEL', debit: log.fuelCost, project: log.project, description: `Fuel ${code} ${log.date}` },
      { account: 'SITE_EXPENSES', credit: log.fuelCost, project: log.project, description: `Fuel ${code} ${log.date}` }
    ]
  });
  return entry._id;
};

const approveOne = async (logId: string, user: any) => {
  if (!isId(logId)) throw new PlantError(400, 'Invalid log id');
  const existing = await EquipmentLog.findById(logId).select('status createdBy project').lean();
  if (!existing) throw new PlantError(404, 'Log not found');
  if (existing.status !== 'submitted') throw new PlantError(409, 'Only submitted logs can be approved');
  if (String(existing.createdBy) === String(user._id) && !(await isAdmin(user))) {
    throw new PlantError(403, 'You cannot approve a log you entered');
  }
  await assertProjectAccess(user, existing.project);

  return inTransaction(async session => {
    // Conditional on status, so two approvers acting at once post the fuel only once
    const log = await EquipmentLog.findOneAndUpdate(
      { _id: logId, status: 'submitted' },
      { $set: { status: 'approved', approvedBy: user._id, approvedAt: new Date() } },
      { new: true, session }
    );
    if (!log) throw new PlantError(409, 'The log was changed by someone else; reload and try again');
    const equipment = await Equipment.findById(log.equipment).select('code').session(session).lean();
    log.fuelJournalEntry = (await postFuel(log, equipment?.code || 'Equipment', user._id, session)) as any;
    await log.save({ session });
    return log;
  });
};

export const approveLog = async (req: Request, res: Response) => {
  try {
    const log = await approveOne(req.params.id, req.user);
    logger.info('Equipment log approved', { userId: String(req.user!._id), logId: req.params.id, fuelPosted: !!log.fuelJournalEntry });
    res.json({ success: true, data: log });
  } catch (error) {
    fail(res, error, 'Error approving the daily log', { logId: req.params.id });
  }
};

// Approves up to 100 logs; each in its own transaction, so one failure does not block the rest.
export const approveLogs = async (req: Request, res: Response) => {
  try {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 100) {
      return res.status(400).json({ success: false, message: 'Send between 1 and 100 log ids' });
    }
    let approved = 0;
    const failed: { id: string; message: string }[] = [];
    for (const id of ids) {
      try {
        await approveOne(String(id), req.user);
        approved += 1;
      } catch (error: any) {
        const known = error instanceof PlantError || error?.name === 'GlPostingError';
        if (!known) logger.error('Bulk log approval failed for one log', { logId: String(id), message: error?.message });
        failed.push({ id: String(id), message: known ? error.message : 'Could not approve this log' });
      }
    }
    logger.info('Equipment logs approved in bulk', { userId: String(req.user!._id), approved, failed: failed.length });
    res.json({ success: true, data: { approved, failed } });
  } catch (error) {
    fail(res, error, 'Error approving daily logs');
  }
};

export const rejectLog = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid log id' });
    const reason = readText(req.body?.reason, 500);
    if (!reason) return res.status(400).json({ success: false, message: 'Give a reason for rejecting the log' });
    const existing = await EquipmentLog.findById(req.params.id).select('status project').lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Log not found' });
    await assertProjectAccess(req.user, existing.project);
    const log = await EquipmentLog.findOneAndUpdate(
      { _id: req.params.id, status: 'submitted' },
      { $set: { status: 'rejected', rejectedBy: req.user!._id, rejectedAt: new Date(), rejectionReason: reason } },
      { new: true }
    );
    if (!log) return res.status(409).json({ success: false, message: 'Only submitted logs can be rejected' });
    logger.info('Equipment log rejected', { userId: String(req.user!._id), logId: req.params.id });
    res.json({ success: true, data: log });
  } catch (error) {
    fail(res, error, 'Error rejecting the daily log', { logId: req.params.id });
  }
};

// Sends an approved, unbilled log back for correction and reverses its fuel posting.
export const reopenLog = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid log id' });
    const existing = await EquipmentLog.findById(req.params.id).select('project').lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Log not found' });
    await assertProjectAccess(req.user, existing.project);
    const reason = readText(req.body?.reason, 300) || 'Log reopened for correction';
    const log = await inTransaction(async session => {
      const current = await EquipmentLog.findOneAndUpdate(
        { _id: req.params.id, status: 'approved', hireBill: null },
        { $set: { status: 'submitted' }, $unset: { approvedBy: 1, approvedAt: 1 } },
        { new: true, session }
      );
      if (!current) throw new PlantError(409, 'Only approved logs that are not on a hire bill can be reopened');
      if (current.fuelJournalEntry) {
        await reverseJournal(current.fuelJournalEntry, req.user!._id as any, reason, session);
        current.fuelJournalEntry = null;
        await current.save({ session });
      }
      return current;
    });
    logger.info('Equipment log reopened', { userId: String(req.user!._id), logId: req.params.id });
    res.json({ success: true, data: log });
  } catch (error) {
    fail(res, error, 'Error reopening the daily log', { logId: req.params.id });
  }
};
