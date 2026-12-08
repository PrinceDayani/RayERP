import { Request, Response } from 'express';
import { Types } from 'mongoose';
import Equipment from './Equipment';
import EquipmentLog from './EquipmentLog';
import HireBill from './HireBill';
import Project from '../../models/Project';
import Contact from '../../models/Contact';
import Employee from '../hr/employees/Employee';
import { computeExpiringDocuments } from './maintenanceService';
import {
  canManage, escapeRegex, fail, isDay, isId, isMonth, projectFilter, projectScope, round2, today
} from './plantHelpers';

const MAX_ROWS = 2000;

const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

const nameMap = async (model: any, ids: Types.ObjectId[], fields: string) => {
  const docs = await model.find({ _id: { $in: ids } }).select(fields).lean();
  return new Map<string, any>(docs.map((doc: any) => [String(doc._id), doc]));
};

/**
 * Utilisation per machine and project from approved logs: working hours against available hours
 * (working plus idle), and availability (available against available plus breakdown).
 */
export const utilisationReport = async (req: Request, res: Response) => {
  try {
    const from = (req.query.from as string) || monthStart(today());
    const to = (req.query.to as string) || today();
    if (!isDay(from) || !isDay(to) || to < from) return res.status(400).json({ success: false, message: 'Give a valid from and to date (YYYY-MM-DD)' });
    const match: Record<string, unknown> = { status: 'approved', date: { $gte: from, $lte: to } };
    const project = projectFilter(await projectScope(req.user), req.query.project);
    if (project) match.project = project;
    if (req.query.equipment) {
      if (!isId(req.query.equipment)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
      match.equipment = new Types.ObjectId(req.query.equipment as string);
    }
    const rows = await EquipmentLog.aggregate([
      { $match: match },
      {
        $group: {
          _id: { equipment: '$equipment', project: '$project' },
          days: { $sum: 1 },
          workingHours: { $sum: '$workingHours' },
          idleHours: { $sum: '$idleHours' },
          breakdownHours: { $sum: '$breakdownHours' },
          fuelLitres: { $sum: '$fuelLitres' },
          fuelCost: { $sum: '$fuelCost' }
        }
      },
      { $limit: MAX_ROWS }
    ]);
    const [machines, projects] = await Promise.all([
      nameMap(Equipment, rows.map(r => r._id.equipment), 'code name category ownership'),
      nameMap(Project, rows.map(r => r._id.project), 'name')
    ]);
    const data = rows
      .map(r => {
        const available = r.workingHours + r.idleHours;
        return {
          equipment: machines.get(String(r._id.equipment)) || { _id: r._id.equipment },
          project: projects.get(String(r._id.project)) || { _id: r._id.project },
          days: r.days,
          workingHours: round2(r.workingHours),
          idleHours: round2(r.idleHours),
          breakdownHours: round2(r.breakdownHours),
          availableHours: round2(available),
          utilisation: available > 0 ? round2((r.workingHours / available) * 100) : 0,
          availability: available + r.breakdownHours > 0 ? round2((available / (available + r.breakdownHours)) * 100) : 0,
          fuelLitres: round2(r.fuelLitres),
          fuelCost: round2(r.fuelCost)
        };
      })
      .sort((a, b) => String(a.equipment.code || '').localeCompare(String(b.equipment.code || '')));
    res.json({ success: true, data: { from, to, rows: data } });
  } catch (error) {
    fail(res, error, 'Error building the utilisation report');
  }
};

/**
 * Plant cost per project per month: hire from posted hire bills (taxable value, in the month of
 * the bill date, as booked in the ledger) and fuel from approved logs (in the month of the log).
 */
export const plantCostReport = async (req: Request, res: Response) => {
  try {
    const currentMonth = today().slice(0, 7);
    const fromMonth = (req.query.fromMonth as string) || currentMonth;
    const toMonth = (req.query.toMonth as string) || currentMonth;
    if (!isMonth(fromMonth) || !isMonth(toMonth) || toMonth < fromMonth) {
      return res.status(400).json({ success: false, message: 'Give a valid month range (YYYY-MM)' });
    }
    const from = `${fromMonth}-01`;
    const to = `${toMonth}-31`;
    const project = projectFilter(await projectScope(req.user), req.query.project);

    const [fuel, hire] = await Promise.all([
      EquipmentLog.aggregate([
        { $match: { status: 'approved', date: { $gte: from, $lte: to }, ...(project ? { project } : {}) } },
        { $group: { _id: { project: '$project', month: { $substrBytes: ['$date', 0, 7] } }, fuel: { $sum: '$fuelCost' }, litres: { $sum: '$fuelLitres' } } },
        { $limit: MAX_ROWS }
      ]),
      HireBill.aggregate([
        { $match: { status: 'posted', billDate: { $gte: from, $lte: to } } },
        { $unwind: '$lines' },
        ...(project ? [{ $match: { 'lines.project': project } }] : []),
        { $group: { _id: { project: '$lines.project', month: { $substrBytes: ['$billDate', 0, 7] } }, hire: { $sum: '$lines.amount' } } },
        { $limit: MAX_ROWS }
      ])
    ]);

    const rows = new Map<string, { project: Types.ObjectId; month: string; hire: number; fuel: number; litres: number }>();
    const row = (projectId: Types.ObjectId, month: string) => {
      const key = `${projectId}:${month}`;
      if (!rows.has(key)) rows.set(key, { project: projectId, month, hire: 0, fuel: 0, litres: 0 });
      return rows.get(key)!;
    };
    fuel.forEach(r => Object.assign(row(r._id.project, r._id.month), { fuel: r.fuel, litres: r.litres }));
    hire.forEach(r => (row(r._id.project, r._id.month).hire = r.hire));

    const projects = await nameMap(Project, Array.from(rows.values()).map(r => r.project), 'name');
    const data = Array.from(rows.values())
      .map(r => ({
        project: projects.get(String(r.project)) || { _id: r.project },
        month: r.month,
        hire: round2(r.hire),
        fuel: round2(r.fuel),
        fuelLitres: round2(r.litres),
        total: round2(r.hire + r.fuel)
      }))
      .sort((a, b) => a.month.localeCompare(b.month) || String(a.project.name || '').localeCompare(String(b.project.name || '')));
    res.json({ success: true, data: { fromMonth, toMonth, rows: data } });
  } catch (error) {
    fail(res, error, 'Error building the plant cost report');
  }
};

export const expiringDocumentsReport = async (req: Request, res: Response) => {
  try {
    const days = Math.min(365, Math.max(0, parseInt(String(req.query.days ?? '30'), 10) || 30));
    res.json({ success: true, data: await computeExpiringDocuments(days) });
  } catch (error) {
    fail(res, error, 'Error building the expiring documents report');
  }
};

// ---- Pickers for the plant screens ----

const LOOKUP_LIMIT = 200;

const searchPattern = (req: Request) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 60) : '';
  return search ? new RegExp(escapeRegex(search), 'i') : null;
};

// Projects the user may deploy to or log against.
export const lookupProjects = async (req: Request, res: Response) => {
  try {
    const scope = await projectScope(req.user);
    const pattern = searchPattern(req);
    const filter: Record<string, unknown> = { status: { $nin: ['cancelled', 'archived'] } };
    if (scope) filter._id = { $in: scope };
    if (pattern) filter.$or = [{ name: pattern }, { jobNumber: pattern }];
    const data = await Project.find(filter).select('name jobNumber status').sort({ name: 1 }).limit(LOOKUP_LIMIT).lean();
    res.json({ success: true, data });
  } catch (error) {
    fail(res, error, 'Error fetching projects');
  }
};

// Vendor contacts. Equipment managers see every vendor; others the shared ones and their own.
export const lookupVendors = async (req: Request, res: Response) => {
  try {
    const pattern = searchPattern(req);
    const filter: Record<string, unknown> = { isVendor: true, status: 'active' };
    if (!(await canManage(req.user))) filter.$and = [{ $or: [{ visibilityLevel: 'universal' }, { createdBy: req.user!._id }] }];
    if (pattern) filter.$or = [{ name: pattern }, { company: pattern }];
    const data = await Contact.find(filter).select('name company').sort({ name: 1 }).limit(LOOKUP_LIMIT).lean();
    res.json({ success: true, data });
  } catch (error) {
    fail(res, error, 'Error fetching vendors');
  }
};

// Active employees who can be named as operators (id, employee code and name only).
export const lookupOperators = async (req: Request, res: Response) => {
  try {
    const pattern = searchPattern(req);
    const filter: Record<string, unknown> = { status: 'active' };
    if (pattern) filter.$or = [{ firstName: pattern }, { lastName: pattern }, { employeeId: pattern }];
    const data = await Employee.find(filter).select('employeeId firstName lastName').sort({ firstName: 1 }).limit(LOOKUP_LIMIT).lean();
    res.json({ success: true, data });
  } catch (error) {
    fail(res, error, 'Error fetching operators');
  }
};

// Machines for pickers: not disposed, optionally only those hired from one vendor.
export const lookupEquipment = async (req: Request, res: Response) => {
  try {
    const pattern = searchPattern(req);
    const filter: Record<string, unknown> = { status: { $ne: 'disposed' } };
    if (req.query.vendor) {
      if (!isId(req.query.vendor)) return res.status(400).json({ success: false, message: 'Invalid vendor id' });
      filter['hire.vendor'] = req.query.vendor;
    }
    if (req.query.ownership) {
      if (!['owned', 'hired'].includes(String(req.query.ownership))) return res.status(400).json({ success: false, message: 'ownership must be owned or hired' });
      filter.ownership = req.query.ownership;
    }
    if (pattern) filter.$or = [{ code: pattern }, { name: pattern }, { registrationNumber: pattern }];
    const data = await Equipment.find(filter)
      .select('code name category meterType ownership status hire.rateBasis hire.rate hire.gstRate')
      .sort({ code: 1 })
      .limit(LOOKUP_LIMIT)
      .lean();
    res.json({ success: true, data });
  } catch (error) {
    fail(res, error, 'Error fetching equipment');
  }
};
