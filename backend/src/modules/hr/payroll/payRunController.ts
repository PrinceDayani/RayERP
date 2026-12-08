import { Request, Response } from 'express';
import { isAdmin } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import PayRun, { PAY_RUN_STATUSES, SCOPE_TYPES } from './PayRun';
import Payslip from './Payslip';
import * as service from './payRunService';
import { buildExport, EXPORT_TYPES, ExportType } from './payrollExports';
import { LineInputs } from './payrollCalculator';
import {
  escapeRegex, isObjectId, pageParams, pagination, parseAmount, parseDayKey, parseText, parseYearMonth, sendError,
} from './payrollHelpers';

const ACTOR_FIELDS = 'name email';

const badId = (res: Response) => res.status(400).json({ success: false, message: 'Invalid pay run id' });

export const listRuns = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req.query, 25, 100);
    const filter: Record<string, unknown> = {};
    const year = Number(req.query.year);
    if (req.query.year !== undefined) {
      if (!Number.isInteger(year) || year < 2000 || year > 2100) return res.status(400).json({ success: false, message: 'Invalid year' });
      filter.year = year;
    }
    if (req.query.status !== undefined) {
      if (!PAY_RUN_STATUSES.includes(req.query.status as any)) return res.status(400).json({ success: false, message: 'Invalid status' });
      filter.status = req.query.status;
    }
    const [runs, total] = await Promise.all([
      PayRun.find(filter)
        .select('-skipped -reversals')
        .sort({ year: -1, month: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('createdBy', ACTOR_FIELDS)
        .populate('approvedBy', ACTOR_FIELDS)
        .lean(),
      PayRun.countDocuments(filter),
    ]);
    res.json({ success: true, data: runs, pagination: pagination(page, limit, total) });
  } catch (error) {
    sendError(res, error, 'List pay runs error', 'Error fetching pay runs');
  }
};

export const createRun = async (req: Request, res: Response) => {
  try {
    const period = parseYearMonth(req.body?.year, req.body?.month);
    if (!period) return res.status(400).json({ success: false, message: 'A valid year and month are required' });
    const type = req.body?.scope?.type ?? 'all';
    if (!SCOPE_TYPES.includes(type)) return res.status(400).json({ success: false, message: 'Scope must be all, department or location' });
    const value = parseText(req.body?.scope?.value, 120);
    if (value === null) return res.status(400).json({ success: false, message: 'Invalid scope value' });
    const remarks = parseText(req.body?.remarks, 300);
    if (remarks === null) return res.status(400).json({ success: false, message: 'Remarks must be text up to 300 characters' });

    const run = await service.createRun({ ...period, scope: { type, value: type === 'all' ? undefined : value }, remarks }, req.user);
    res.status(201).json({ success: true, data: run });
  } catch (error) {
    sendError(res, error, 'Create pay run error', 'Error creating pay run');
  }
};

export const getRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const run = await PayRun.findById(req.params.id)
      .populate('createdBy', ACTOR_FIELDS)
      .populate('preparedBy', ACTOR_FIELDS)
      .populate('approvedBy', ACTOR_FIELDS)
      .populate('postedBy', ACTOR_FIELDS)
      .populate('paidBy', ACTOR_FIELDS)
      .populate('reversals.by', ACTOR_FIELDS)
      .populate('journalEntry', 'entryNumber')
      .populate('paymentJournalEntry', 'entryNumber')
      .populate('reversals.journalEntry', 'entryNumber')
      .lean();
    if (!run) return res.status(404).json({ success: false, message: 'Pay run not found' });
    res.json({ success: true, data: run });
  } catch (error) {
    sendError(res, error, 'Get pay run error', 'Error fetching pay run');
  }
};

// The run grid: every figure a reviewer needs, without the stored recalculation context.
export const listRunPayslips = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const { page, limit, skip } = pageParams(req.query, 50, 200);
    const filter: Record<string, unknown> = { run: req.params.id };
    const search = parseText(req.query.search, 80);
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ 'employeeSnapshot.name': rx }, { 'employeeSnapshot.employeeId': rx }];
    }
    if (req.query.flagged === 'true') filter['notes.0'] = { $exists: true };
    const [slips, total] = await Promise.all([
      Payslip.find(filter)
        .select('-context -monthly -advanceRecoveries')
        .sort({ 'employeeSnapshot.name': 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Payslip.countDocuments(filter),
    ]);
    res.json({ success: true, data: slips, pagination: pagination(page, limit, total) });
  } catch (error) {
    sendError(res, error, 'List run payslips error', 'Error fetching payslips');
  }
};

export const computeRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    res.json({ success: true, data: await service.computeRun(req.params.id, req.user) });
  } catch (error) {
    sendError(res, error, 'Compute pay run error', 'Error computing pay run');
  }
};

const readInputs = (raw: any): { inputs?: LineInputs; error?: string } => {
  const inputs: Partial<LineInputs> = {};
  for (const field of ['overtime', 'arrears', 'otherEarnings', 'otherDeductions'] as const) {
    const value = parseAmount(raw?.[field], 10_000_000);
    if (value === null) return { error: `${field} must be an amount from 0 to 1,00,00,000` };
    inputs[field] = value;
  }
  if (raw?.lopOverride === null || raw?.lopOverride === undefined || raw?.lopOverride === '') {
    inputs.lopOverride = null;
  } else {
    const lop = Number(raw.lopOverride);
    if (!Number.isFinite(lop) || lop < 0 || lop > 31 || Math.round(lop * 2) !== lop * 2) {
      return { error: 'LOP days must be 0 to 31, in half days' };
    }
    inputs.lopOverride = lop;
  }
  const note = parseText(raw?.note, 200);
  if (note === null) return { error: 'Note must be text up to 200 characters' };
  inputs.note = note;
  return { inputs: inputs as LineInputs };
};

export const updateRunInputs = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const lines = req.body?.lines;
    if (!Array.isArray(lines) || lines.length === 0 || lines.length > 200) {
      return res.status(400).json({ success: false, message: 'lines must list 1 to 200 payslips' });
    }
    const changes: service.InputChange[] = [];
    const seen = new Set<string>();
    for (const line of lines) {
      if (!isObjectId(line?.payslip)) return res.status(400).json({ success: false, message: 'Each line needs a valid payslip id' });
      if (seen.has(line.payslip)) return res.status(400).json({ success: false, message: 'A payslip appears twice' });
      seen.add(line.payslip);
      const { inputs, error } = readInputs(line);
      if (error) return res.status(400).json({ success: false, message: error });
      changes.push({ payslip: line.payslip, inputs });
    }
    res.json({ success: true, data: await service.updateInputs(req.params.id, changes, req.user) });
  } catch (error) {
    sendError(res, error, 'Update pay run inputs error', 'Error saving payroll inputs');
  }
};

export const approveRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    res.json({ success: true, data: await service.approveRun(req.params.id, req.user, await isAdmin(req.user)) });
  } catch (error) {
    sendError(res, error, 'Approve pay run error', 'Error approving pay run');
  }
};

export const reopenRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    res.json({ success: true, data: await service.reopenRun(req.params.id, req.user) });
  } catch (error) {
    sendError(res, error, 'Reopen pay run error', 'Error reopening pay run');
  }
};

export const postRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    res.json({ success: true, data: await service.postRun(req.params.id, req.user) });
  } catch (error) {
    sendError(res, error, 'Post pay run error', 'Error posting pay run');
  }
};

export const reverseRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const reason = parseText(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ success: false, message: 'A reason (up to 300 characters) is required' });
    res.json({ success: true, data: await service.reverseRun(req.params.id, reason, req.user) });
  } catch (error) {
    sendError(res, error, 'Reverse pay run error', 'Error reversing pay run');
  }
};

export const payRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const paymentDate = parseDayKey(req.body?.paymentDate);
    if (!paymentDate) return res.status(400).json({ success: false, message: 'Payment date must be YYYY-MM-DD' });
    const bankReference = parseText(req.body?.bankReference, 60);
    if (!bankReference) return res.status(400).json({ success: false, message: 'Bank reference (up to 60 characters) is required' });
    res.json({ success: true, data: await service.payRun(req.params.id, { paymentDate, bankReference }, req.user) });
  } catch (error) {
    sendError(res, error, 'Pay pay run error', 'Error recording salary payment');
  }
};

export const deleteRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    await service.deleteRun(req.params.id, req.user);
    res.json({ success: true, message: 'Pay run deleted' });
  } catch (error) {
    sendError(res, error, 'Delete pay run error', 'Error deleting pay run');
  }
};

/** The file as text plus the employees it leaves out, so the page can list them before download. */
export const exportRun = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const type = req.params.type as ExportType;
    if (!EXPORT_TYPES.includes(type)) return res.status(400).json({ success: false, message: `Export type must be one of ${EXPORT_TYPES.join(', ')}` });
    const run = await PayRun.findById(req.params.id);
    if (!run) return res.status(404).json({ success: false, message: 'Pay run not found' });
    const file = await buildExport(run, type);
    logger.info('Pay run exported', { runId: req.params.id, type, rows: file.rows, skipped: file.skipped.length, userId: String(req.user._id) });
    res.json({ success: true, data: file });
  } catch (error) {
    sendError(res, error, 'Export pay run error', 'Error building export');
  }
};
