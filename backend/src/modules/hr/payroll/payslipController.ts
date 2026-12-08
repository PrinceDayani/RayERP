import { Request, Response } from 'express';
import Employee from '../employees/Employee';
import { logger } from '../../../utils/logger';
import Payslip, { IPayslip, PAYSLIP_STATUSES } from './Payslip';
import { renderPayslipPdf } from './payslipPdf';
import { escapeRegex, isObjectId, pageParams, pagination, parseText, sendError } from './payrollHelpers';

// Employees see a payslip only once its run is posted: earlier figures can still change.
const RELEASED = ['posted', 'paid'];

const LIST_FIELDS = 'run runNumber employee year month status employeeSnapshot.employeeId employeeSnapshot.name employeeSnapshot.department days.payableDays days.lopDays grossEarnings totalDeductions netPay';

const sendPdf = async (res: Response, slip: IPayslip) => {
  const pdf = await renderPayslipPdf(slip);
  const name = `Payslip_${slip.employeeSnapshot.employeeId || 'employee'}_${slip.year}-${String(slip.month).padStart(2, '0')}.pdf`
    .replace(/[^A-Za-z0-9_.-]/g, '_');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(pdf);
};

/** Payslips across runs, by period, run, employee or status. */
export const listPayslips = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req.query, 50, 100);
    const filter: Record<string, unknown> = {};
    if (req.query.year !== undefined) {
      const year = Number(req.query.year);
      if (!Number.isInteger(year) || year < 2000 || year > 2100) return res.status(400).json({ success: false, message: 'Invalid year' });
      filter.year = year;
    }
    if (req.query.month !== undefined) {
      const month = Number(req.query.month);
      if (!Number.isInteger(month) || month < 1 || month > 12) return res.status(400).json({ success: false, message: 'Invalid month' });
      filter.month = month;
    }
    for (const field of ['run', 'employee'] as const) {
      if (req.query[field] === undefined) continue;
      if (!isObjectId(req.query[field])) return res.status(400).json({ success: false, message: `Invalid ${field} id` });
      filter[field] = req.query[field];
    }
    if (req.query.status !== undefined) {
      if (!PAYSLIP_STATUSES.includes(req.query.status as any)) return res.status(400).json({ success: false, message: 'Invalid status' });
      filter.status = req.query.status;
    }
    const search = parseText(req.query.search, 80);
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ 'employeeSnapshot.name': rx }, { 'employeeSnapshot.employeeId': rx }];
    }

    const [slips, total] = await Promise.all([
      Payslip.find(filter).select(LIST_FIELDS).sort({ year: -1, month: -1, 'employeeSnapshot.name': 1 }).skip(skip).limit(limit).lean(),
      Payslip.countDocuments(filter),
    ]);
    res.json({ success: true, data: slips, pagination: pagination(page, limit, total) });
  } catch (error) {
    sendError(res, error, 'List payslips error', 'Error fetching payslips');
  }
};

export const getPayslip = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid payslip id' });
    const slip = await Payslip.findById(req.params.id).select('-context').lean();
    if (!slip) return res.status(404).json({ success: false, message: 'Payslip not found' });
    res.json({ success: true, data: slip });
  } catch (error) {
    sendError(res, error, 'Get payslip error', 'Error fetching payslip');
  }
};

export const downloadPayslip = async (req: Request, res: Response) => {
  try {
    if (!isObjectId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid payslip id' });
    const slip = await Payslip.findById(req.params.id);
    if (!slip) return res.status(404).json({ success: false, message: 'Payslip not found' });
    await sendPdf(res, slip);
  } catch (error) {
    sendError(res, error, 'Payslip PDF error', 'Error generating payslip PDF');
  }
};

// Self-service is anchored on the HR record: a user without an Employee has no payslips.
const ownEmployeeId = async (req: Request, res: Response) => {
  const employee = await Employee.findOne({ user: req.user._id }).select('_id').lean();
  if (!employee) {
    res.status(403).json({ success: false, message: 'No employee record is linked to your account' });
    return null;
  }
  return employee._id;
};

export const listMyPayslips = async (req: Request, res: Response) => {
  try {
    const employeeId = await ownEmployeeId(req, res);
    if (!employeeId) return;
    const { page, limit, skip } = pageParams(req.query, 24, 60);
    const filter = { employee: employeeId, status: { $in: RELEASED } };
    const [slips, total] = await Promise.all([
      Payslip.find(filter).select(LIST_FIELDS).sort({ year: -1, month: -1 }).skip(skip).limit(limit).lean(),
      Payslip.countDocuments(filter),
    ]);
    res.json({ success: true, data: slips, pagination: pagination(page, limit, total) });
  } catch (error) {
    sendError(res, error, 'List own payslips error', 'Error fetching your payslips');
  }
};

const findOwnSlip = async (req: Request, res: Response) => {
  if (!isObjectId(req.params.id)) {
    res.status(400).json({ success: false, message: 'Invalid payslip id' });
    return null;
  }
  const employeeId = await ownEmployeeId(req, res);
  if (!employeeId) return null;
  // Another employee's slip answers as not found, so ids cannot be probed.
  const slip = await Payslip.findOne({ _id: req.params.id, employee: employeeId, status: { $in: RELEASED } }).select('-context');
  if (!slip) res.status(404).json({ success: false, message: 'Payslip not found' });
  return slip;
};

export const getMyPayslip = async (req: Request, res: Response) => {
  try {
    const slip = await findOwnSlip(req, res);
    if (!slip) return;
    res.json({ success: true, data: slip.toObject() });
  } catch (error) {
    sendError(res, error, 'Get own payslip error', 'Error fetching your payslip');
  }
};

export const downloadMyPayslip = async (req: Request, res: Response) => {
  try {
    const slip = await findOwnSlip(req, res);
    if (!slip) return;
    logger.info('Own payslip downloaded', { payslipId: String(slip._id), userId: String(req.user._id) });
    await sendPdf(res, slip);
  } catch (error) {
    sendError(res, error, 'Own payslip PDF error', 'Error generating your payslip PDF');
  }
};
