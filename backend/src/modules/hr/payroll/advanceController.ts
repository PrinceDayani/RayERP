import { Request, Response } from 'express';
import Employee from '../employees/Employee';
import { isAdmin } from '../../../utils/effectivePermissions';
import SalaryAdvance, { ADVANCE_STATUSES } from './SalaryAdvance';
import * as service from './advanceService';
import { escapeRegex, isObjectId, pageParams, pagination, parseAmount, parseDayKey, parseText, parseYearMonth, sendError } from './payrollHelpers';

const ACTOR_FIELDS = 'name email';
const EMPLOYEE_FIELDS = 'employeeId firstName lastName department';

const badId = (res: Response) => res.status(400).json({ success: false, message: 'Invalid advance id' });

const readAdvance = (body: any): { data?: service.AdvanceInput; error?: string } => {
  const type = body?.type ?? 'advance';
  if (!['advance', 'loan'].includes(type)) return { error: "Type must be 'advance' or 'loan'" };
  const amount = parseAmount(body?.amount, 10_000_000);
  if (amount === null || !(amount >= 1)) return { error: 'Amount must be from 1 to 1,00,00,000' };
  const purpose = parseText(body?.purpose, 300);
  if (purpose === null) return { error: 'Purpose must be text up to 300 characters' };

  const hasAmount = body?.instalmentAmount !== undefined && body?.instalmentAmount !== null && body?.instalmentAmount !== '';
  const hasCount = body?.instalments !== undefined && body?.instalments !== null && body?.instalments !== '';
  if (hasAmount === hasCount) return { error: 'Give either the instalment amount or the number of instalments' };
  let instalmentAmount: number | undefined;
  let instalments: number | undefined;
  if (hasAmount) {
    const value = parseAmount(body.instalmentAmount, 10_000_000);
    if (value === null || !(value >= 1)) return { error: 'Instalment amount must be at least 1' };
    instalmentAmount = value;
  } else {
    const count = Number(body.instalments);
    if (!Number.isInteger(count) || count < 1 || count > 120) return { error: 'Instalments must be a whole number from 1 to 120' };
    instalments = count;
  }

  const start = parseYearMonth(body?.recoveryStartYear, body?.recoveryStartMonth);
  if (!start) return { error: 'A valid recovery start year and month are required' };

  return {
    data: {
      type, amount, purpose, instalmentAmount, instalments,
      recoveryStartYear: start.year, recoveryStartMonth: start.month,
    },
  };
};

export const listAdvances = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req.query, 25, 100);
    const filter: Record<string, unknown> = {};
    if (req.query.status !== undefined) {
      if (!ADVANCE_STATUSES.includes(req.query.status as any)) return res.status(400).json({ success: false, message: 'Invalid status' });
      filter.status = req.query.status;
    }
    if (req.query.employee !== undefined) {
      if (!isObjectId(req.query.employee)) return res.status(400).json({ success: false, message: 'Invalid employee id' });
      filter.employee = req.query.employee;
    }
    const search = parseText(req.query.search, 80);
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      const matches = await Employee.find({ $or: [{ firstName: rx }, { lastName: rx }, { employeeId: rx }] }).select('_id').limit(200).lean();
      filter.$or = [{ number: rx }, { employee: { $in: matches.map(m => m._id) } }];
    }
    const [advances, total] = await Promise.all([
      SalaryAdvance.find(filter)
        .select('-recoveries')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('employee', EMPLOYEE_FIELDS)
        .populate('createdBy', ACTOR_FIELDS)
        .lean(),
      SalaryAdvance.countDocuments(filter),
    ]);
    res.json({
      success: true,
      data: advances.map(a => ({ ...a, balance: Math.round((a.amount - a.recoveredAmount) * 100) / 100 })),
      pagination: pagination(page, limit, total),
    });
  } catch (error) {
    sendError(res, error, 'List advances error', 'Error fetching advances');
  }
};

export const getAdvance = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const advance = await SalaryAdvance.findById(req.params.id)
      .populate('employee', EMPLOYEE_FIELDS)
      .populate('createdBy', ACTOR_FIELDS)
      .populate('disbursedBy', ACTOR_FIELDS)
      .populate('cancelledBy', ACTOR_FIELDS)
      .populate('journalEntry', 'entryNumber')
      .populate('reversalJournalEntry', 'entryNumber')
      .populate('recoveries.run', 'number')
      .populate('recoveries.settlement', 'number')
      .lean();
    if (!advance) return res.status(404).json({ success: false, message: 'Advance not found' });
    res.json({
      success: true,
      data: {
        ...advance,
        balance: Math.round((advance.amount - advance.recoveredAmount) * 100) / 100,
        schedule: service.projectedSchedule(advance as any),
      },
    });
  } catch (error) {
    sendError(res, error, 'Get advance error', 'Error fetching advance');
  }
};

export const createAdvance = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.body?.employee)) return res.status(400).json({ success: false, message: 'Valid employee is required' });
    const { data, error } = readAdvance(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    res.status(201).json({ success: true, data: await service.createAdvance(req.body.employee, data!, req.user) });
  } catch (error) {
    sendError(res, error, 'Create advance error', 'Error saving advance');
  }
};

export const updateAdvance = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const { data, error } = readAdvance(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    res.json({ success: true, data: await service.updateAdvance(req.params.id, data!, req.user) });
  } catch (error) {
    sendError(res, error, 'Update advance error', 'Error saving advance');
  }
};

export const disburseAdvance = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const disbursementDate = parseDayKey(req.body?.disbursementDate);
    if (!disbursementDate) return res.status(400).json({ success: false, message: 'Disbursement date must be YYYY-MM-DD' });
    const bankReference = parseText(req.body?.bankReference, 60);
    if (!bankReference) return res.status(400).json({ success: false, message: 'Bank reference (up to 60 characters) is required' });
    res.json({
      success: true,
      data: await service.disburseAdvance(req.params.id, { disbursementDate, bankReference }, req.user, await isAdmin(req.user)),
    });
  } catch (error) {
    sendError(res, error, 'Disburse advance error', 'Error disbursing advance');
  }
};

export const cancelAdvance = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return badId(res);
    const reason = parseText(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ success: false, message: 'A reason (up to 300 characters) is required' });
    res.json({ success: true, data: await service.cancelAdvance(req.params.id, reason, req.user) });
  } catch (error) {
    sendError(res, error, 'Cancel advance error', 'Error cancelling advance');
  }
};
