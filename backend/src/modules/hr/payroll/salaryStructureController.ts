import { Request, Response } from 'express';
import { Types } from 'mongoose';
import Employee from '../employees/Employee';
import Department from '../departments/Department';
import Location from '../../organization/locations/Location';
import { dayKey } from '../../organization/workSchedule/scheduleService';
import { appTimezone } from '../../../utils/timezoneHelper';
import { logger } from '../../../utils/logger';
import SalaryStructure, { IAllowance } from './SalaryStructure';
import Payslip, { LOCKED_PAYSLIP_STATUSES } from './Payslip';
import { componentsGross } from './payrollCalculator';
import { componentsOf, fullName, locationStates, structuresInForce } from './payRunService';
import {
  escapeRegex, isObjectId, keyToDate, pageParams, pagination, parseAmount, parseText, periodLabel, sendError,
} from './payrollHelpers';

const MONTH = /^(\d{4})-(\d{2})$/;
const ESI_IP = /^\d{10}$/;

const currentYearMonth = () => {
  const [year, month] = dayKey(new Date(), appTimezone()).split('-').map(Number);
  return { year, month };
};

interface StructureInput {
  effectiveFrom: Date;
  basic: number;
  da: number;
  hra: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowances: IAllowance[];
  pfApplicable: boolean;
  esiApplicable: boolean;
  esiIpNumber?: string;
  ptState?: string;
  remarks?: string;
}

const readStructure = (body: any): { data?: StructureInput; error?: string } => {
  const month = typeof body?.effectiveFrom === 'string' ? body.effectiveFrom.trim().match(MONTH) : null;
  if (!month || +month[2] < 1 || +month[2] > 12 || +month[1] < 2000 || +month[1] > 2100) {
    return { error: 'effectiveFrom must be a month as YYYY-MM' };
  }

  const amounts: Record<string, number> = {};
  for (const field of ['basic', 'da', 'hra', 'conveyance', 'specialAllowance']) {
    const value = parseAmount(body[field], 10_000_000);
    if (value === null) return { error: `${field} must be an amount from 0 to 1,00,00,000` };
    amounts[field] = value;
  }
  if (!(amounts.basic > 0)) return { error: 'Basic pay is required' };

  const rawOthers = body.otherAllowances ?? [];
  if (!Array.isArray(rawOthers) || rawOthers.length > 10) return { error: 'otherAllowances must be a list of at most 10' };
  const otherAllowances: IAllowance[] = [];
  for (const a of rawOthers) {
    const name = parseText(a?.name, 60);
    const amount = parseAmount(a?.amount, 10_000_000);
    if (!name) return { error: 'Each other allowance needs a name (up to 60 characters)' };
    if (amount === null) return { error: `${name}: amount is not valid` };
    if (otherAllowances.some(o => o.name.toLowerCase() === name.toLowerCase())) return { error: `Allowance "${name}" appears twice` };
    otherAllowances.push({ name, amount });
  }

  const esiIpNumber = parseText(body.esiIpNumber, 20);
  if (esiIpNumber === null || (esiIpNumber && !ESI_IP.test(esiIpNumber))) return { error: 'ESI IP number must be 10 digits' };
  const ptState = parseText(body.ptState, 60);
  if (ptState === null) return { error: 'PT state must be text up to 60 characters' };
  const remarks = parseText(body.remarks, 300);
  if (remarks === null) return { error: 'Remarks must be text up to 300 characters' };

  return {
    data: {
      effectiveFrom: keyToDate(`${month[1]}-${month[2]}-01`),
      basic: amounts.basic,
      da: amounts.da,
      hra: amounts.hra,
      conveyance: amounts.conveyance,
      specialAllowance: amounts.specialAllowance,
      otherAllowances,
      pfApplicable: body.pfApplicable === true,
      esiApplicable: body.esiApplicable === true,
      esiIpNumber,
      ptState,
      remarks,
    },
  };
};

/** A revision may not start in or before a month whose payroll is already final for the employee. */
const finalisedFrom = async (employeeId: Types.ObjectId | string, effectiveFrom: Date) => {
  const year = effectiveFrom.getUTCFullYear();
  const month = effectiveFrom.getUTCMonth() + 1;
  return Payslip.findOne({
    employee: employeeId,
    status: { $in: LOCKED_PAYSLIP_STATUSES },
    $or: [{ year: { $gt: year } }, { year, month: { $gte: month } }],
  }).sort({ year: -1, month: -1 }).select('year month').lean();
};

/** Active (or all) employees with the salary structure in force this month, for the structures grid. */
export const listPayrollEmployees = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req.query, 50, 100);
    const filter: Record<string, unknown> = {};
    if (req.query.status !== 'all') filter.status = 'active';
    const search = parseText(req.query.search, 80);
    if (search) {
      const rx = new RegExp(escapeRegex(search), 'i');
      filter.$or = [{ firstName: rx }, { lastName: rx }, { employeeId: rx }];
    }
    const department = parseText(req.query.department, 120);
    if (department) filter.$and = [{ $or: [{ department }, { departments: department }] }];
    const location = parseText(req.query.location, 120);
    if (location) filter.workLocation = location;

    const [employees, total] = await Promise.all([
      Employee.find(filter)
        .select('employeeId firstName lastName department position jobTitle workLocation status hireDate compensation.monthlyGross salary')
        .sort({ firstName: 1, lastName: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Employee.countDocuments(filter),
    ]);
    const { year, month } = currentYearMonth();
    const structures = await structuresInForce(employees.map(e => e._id as Types.ObjectId), year, month);

    res.json({
      success: true,
      data: employees.map(e => {
        const s = structures.get(String(e._id));
        return {
          _id: e._id,
          employeeId: e.employeeId,
          name: fullName(e),
          department: e.department,
          designation: e.jobTitle || e.position,
          workLocation: e.workLocation,
          status: e.status,
          recordedMonthlyGross: e.compensation?.monthlyGross ?? (e.salary ? Math.round(e.salary / 12) : null),
          structure: s
            ? { _id: s._id, effectiveFrom: s.effectiveFrom, monthlyGross: componentsGross(componentsOf(s)), pfApplicable: s.pfApplicable, esiApplicable: s.esiApplicable }
            : null,
        };
      }),
      pagination: pagination(page, limit, total),
    });
  } catch (error) {
    sendError(res, error, 'List payroll employees error', 'Error fetching employees');
  }
};

/** Departments and locations a pay run can be limited to. */
export const getScopeOptions = async (_req: Request, res: Response) => {
  try {
    const [departments, locations] = await Promise.all([
      Department.find({ status: 'active' }).select('name').sort({ name: 1 }).lean(),
      Location.find({ active: true }).select('name').sort({ name: 1 }).lean(),
    ]);
    res.json({ success: true, data: { departments: departments.map(d => d.name), locations: locations.map(l => l.name) } });
  } catch (error) {
    sendError(res, error, 'Payroll scope options error', 'Error fetching departments and locations');
  }
};

/** An employee's structure revisions, newest first, and figures from their record to start a new one. */
export const getEmployeeStructures = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    if (!isObjectId(employeeId)) return res.status(400).json({ success: false, message: 'Invalid employee id' });
    const employee = await Employee.findById(employeeId)
      .select('employeeId firstName lastName department position jobTitle workLocation status hireDate salary compensation statutory employmentCategory address.state')
      .lean();
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' });

    const history = await SalaryStructure.find({ employee: employee._id })
      .sort({ effectiveFrom: -1 })
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .lean();
    const locked = new Set(
      (await Payslip.distinct('structure', { structure: { $in: history.map(h => h._id) }, status: { $in: LOCKED_PAYSLIP_STATUSES } })).map(String)
    );
    const states = await locationStates();
    const category = employee.employmentCategory || '';

    res.json({
      success: true,
      data: {
        employee: {
          _id: employee._id,
          employeeId: employee.employeeId,
          name: fullName(employee),
          department: employee.department,
          designation: employee.jobTitle || employee.position,
          workLocation: employee.workLocation,
          status: employee.status,
          dateOfJoining: employee.hireDate,
        },
        // Figures already on the employee record. They carry only a monthly gross, not its split,
        // so the form starts with the gross in Basic for HR to divide.
        fromEmployeeRecord: {
          monthlyGross: employee.compensation?.monthlyGross ?? (employee.salary ? Math.round(employee.salary / 12) : null),
          annualSalary: employee.salary ?? null,
          pfApplicable: employee.statutory?.pfApplicable ?? category.includes('(PF)'),
          esiApplicable: employee.statutory?.esicApplicable ?? false,
          monthlyTds: employee.compensation?.tds ?? null,
          employmentCategory: employee.employmentCategory || null,
          ptState: (employee.workLocation && states.get(employee.workLocation)) || employee.address?.state || null,
        },
        history: history.map(h => ({
          ...h,
          monthlyGross: componentsGross(componentsOf(h)),
          locked: locked.has(String(h._id)),
        })),
      },
    });
  } catch (error) {
    sendError(res, error, 'Get salary structures error', 'Error fetching salary structures');
  }
};

export const createStructure = async (req: Request, res: Response) => {
  try {
    const employeeId = req.body?.employee;
    if (!isObjectId(employeeId)) return res.status(400).json({ success: false, message: 'Valid employee is required' });
    const { data, error } = readStructure(req.body);
    if (error) return res.status(400).json({ success: false, message: error });
    if (!(await Employee.exists({ _id: employeeId }))) return res.status(404).json({ success: false, message: 'Employee not found' });

    const final = await finalisedFrom(employeeId, data.effectiveFrom);
    if (final) {
      return res.status(409).json({ success: false, message: `Payroll for ${periodLabel(final.year, final.month)} is final. Start the revision from a later month.` });
    }
    if (await SalaryStructure.exists({ employee: employeeId, effectiveFrom: data.effectiveFrom })) {
      return res.status(409).json({ success: false, message: 'A revision already starts in that month. Edit it instead.' });
    }

    const structure = await SalaryStructure.create({ ...data, employee: employeeId, createdBy: req.user._id, updatedBy: req.user._id });
    logger.info('Salary structure created', { structureId: String(structure._id), employeeId, userId: String(req.user._id) });
    res.status(201).json({ success: true, data: structure });
  } catch (error) {
    sendError(res, error, 'Create salary structure error', 'Error saving salary structure');
  }
};

export const updateStructure = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!isObjectId(id)) return res.status(400).json({ success: false, message: 'Invalid structure id' });
    const structure = await SalaryStructure.findById(id);
    if (!structure) return res.status(404).json({ success: false, message: 'Salary structure not found' });
    if (await Payslip.exists({ structure: structure._id, status: { $in: LOCKED_PAYSLIP_STATUSES } })) {
      return res.status(409).json({ success: false, message: 'This revision is used by final payroll. Add a new revision instead.' });
    }
    const { data, error } = readStructure(req.body);
    if (error) return res.status(400).json({ success: false, message: error });

    if (data.effectiveFrom.getTime() !== structure.effectiveFrom.getTime()) {
      const final = await finalisedFrom(structure.employee, data.effectiveFrom);
      if (final) {
        return res.status(409).json({ success: false, message: `Payroll for ${periodLabel(final.year, final.month)} is final. Start the revision from a later month.` });
      }
      if (await SalaryStructure.exists({ employee: structure.employee, effectiveFrom: data.effectiveFrom, _id: { $ne: structure._id } })) {
        return res.status(409).json({ success: false, message: 'Another revision already starts in that month' });
      }
    }

    structure.set({ ...data, updatedBy: req.user._id });
    await structure.save();
    logger.info('Salary structure updated', { structureId: id, userId: String(req.user._id) });
    res.json({ success: true, data: structure });
  } catch (error) {
    sendError(res, error, 'Update salary structure error', 'Error saving salary structure');
  }
};

export const deleteStructure = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!isObjectId(id)) return res.status(400).json({ success: false, message: 'Invalid structure id' });
    const structure = await SalaryStructure.findById(id).select('_id');
    if (!structure) return res.status(404).json({ success: false, message: 'Salary structure not found' });
    if (await Payslip.exists({ structure: structure._id, status: { $in: LOCKED_PAYSLIP_STATUSES } })) {
      return res.status(409).json({ success: false, message: 'This revision is used by final payroll and cannot be deleted' });
    }
    await SalaryStructure.deleteOne({ _id: structure._id });
    logger.info('Salary structure deleted', { structureId: id, userId: String(req.user._id) });
    res.json({ success: true, message: 'Salary structure deleted' });
  } catch (error) {
    sendError(res, error, 'Delete salary structure error', 'Error deleting salary structure');
  }
};
