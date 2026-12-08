import { Request, Response } from 'express';
import Equipment from './Equipment';
import MaintenancePlan, { IMaintenancePlan } from './MaintenancePlan';
import ServiceRecord, { SERVICE_TYPES } from './ServiceRecord';
import EquipmentBreakdown from './EquipmentBreakdown';
import Contact from '../../models/Contact';
import { computeDueServices } from './maintenanceService';
import { logger } from '../../utils/logger';
import {
  PlantError, addDays, assertProjectAccess, fail, inTransaction, isDay, isId, pageParams, projectScope,
  readAmount, readText, returnToService, sendPage, toId, today
} from './plantHelpers';

const scheduleNext = (plan: IMaintenancePlan) => {
  plan.nextDueOn = plan.basis === 'days' && plan.lastDoneOn ? addDays(plan.lastDoneOn, plan.interval) : null;
  plan.nextDueMeter = plan.basis === 'meter' && plan.lastDoneMeter !== undefined && plan.lastDoneMeter !== null
    ? plan.lastDoneMeter + plan.interval
    : null;
};

const equipmentQuery = (value: unknown, filter: Record<string, unknown>) => {
  if (!value) return;
  if (!isId(value)) throw new PlantError(400, 'Invalid equipment id');
  filter.equipment = value;
};

// ---- Plans ----

export const listPlans = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req);
    const filter: Record<string, unknown> = {};
    equipmentQuery(req.query.equipment, filter);
    if (req.query.active !== undefined && req.query.active !== '') filter.active = req.query.active === 'true';
    const [items, total] = await Promise.all([
      MaintenancePlan.find(filter).populate('equipment', 'code name meterType').sort({ nextDueOn: 1, createdAt: -1 }).skip(skip).limit(limit).lean(),
      MaintenancePlan.countDocuments(filter)
    ]);
    sendPage(res, items, total, page, limit);
  } catch (error) {
    fail(res, error, 'Error fetching maintenance plans');
  }
};

const applyPlanFields = (plan: IMaintenancePlan, body: any, creating: boolean) => {
  if (body.title !== undefined || creating) {
    const title = readText(body.title, 120);
    if (!title) throw new PlantError(400, 'title is required (up to 120 characters)');
    plan.title = title;
  }
  if (body.basis !== undefined || creating) {
    if (!['meter', 'days'].includes(body.basis)) throw new PlantError(400, 'basis must be meter or days');
    plan.basis = body.basis;
  }
  if (body.interval !== undefined || creating) {
    const interval = Number(body.interval);
    if (!Number.isInteger(interval) || interval < 1 || interval > 100000) throw new PlantError(400, 'interval must be a whole number from 1');
    plan.interval = interval;
  }
  if (body.lastDoneOn !== undefined) {
    if (body.lastDoneOn && !isDay(body.lastDoneOn)) throw new PlantError(400, 'last done date must be YYYY-MM-DD');
    if (body.lastDoneOn && body.lastDoneOn > today()) throw new PlantError(400, 'The last service date is in the future');
    plan.lastDoneOn = body.lastDoneOn || undefined;
  }
  if (body.lastDoneMeter !== undefined) {
    const { value, error } = readAmount(body.lastDoneMeter, 'last service reading', 1e8);
    if (error) throw new PlantError(400, error);
    plan.lastDoneMeter = value;
  }
  if (body.active !== undefined) plan.active = body.active === true;
  if (body.notes !== undefined) plan.notes = readText(body.notes, 500);
  if (plan.basis === 'days' && !plan.lastDoneOn) throw new PlantError(400, 'A day-based plan needs the last service date');
  if (plan.basis === 'meter' && (plan.lastDoneMeter === undefined || plan.lastDoneMeter === null)) {
    throw new PlantError(400, 'A meter-based plan needs the meter reading at the last service');
  }
  scheduleNext(plan);
};

export const createPlan = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (!isId(body.equipment)) return res.status(400).json({ success: false, message: 'Choose a machine' });
    const equipment = await Equipment.findById(body.equipment).select('status').lean();
    if (!equipment) return res.status(404).json({ success: false, message: 'Equipment not found' });
    if (equipment.status === 'disposed') return res.status(409).json({ success: false, message: 'The machine has been disposed of' });
    const plan = new MaintenancePlan({ equipment: body.equipment, active: true, createdBy: req.user!._id, updatedBy: req.user!._id });
    applyPlanFields(plan, { ...body, lastDoneOn: body.lastDoneOn ?? (body.basis === 'days' ? today() : undefined) }, true);
    await plan.save();
    logger.info('Maintenance plan created', { userId: String(req.user!._id), planId: String(plan._id) });
    res.status(201).json({ success: true, data: plan });
  } catch (error) {
    fail(res, error, 'Error creating the maintenance plan');
  }
};

export const updatePlan = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid plan id' });
    const plan = await MaintenancePlan.findById(req.params.id);
    if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' });
    applyPlanFields(plan, req.body || {}, false);
    plan.updatedBy = req.user!._id;
    await plan.save();
    logger.info('Maintenance plan updated', { userId: String(req.user!._id), planId: req.params.id });
    res.json({ success: true, data: plan });
  } catch (error) {
    fail(res, error, 'Error updating the maintenance plan', { planId: req.params.id });
  }
};

export const deletePlan = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid plan id' });
    if (await ServiceRecord.exists({ plan: req.params.id })) {
      return res.status(409).json({ success: false, message: 'Service records refer to this plan; mark it inactive instead' });
    }
    const deleted = await MaintenancePlan.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Plan not found' });
    logger.info('Maintenance plan deleted', { userId: String(req.user!._id), planId: req.params.id });
    res.json({ success: true, message: 'Plan deleted' });
  } catch (error) {
    fail(res, error, 'Error deleting the maintenance plan', { planId: req.params.id });
  }
};

// Services due within the given days (default 7) or overdue; the same list the daily job notifies.
export const listDueServices = async (req: Request, res: Response) => {
  try {
    const days = Math.min(90, Math.max(0, parseInt(String(req.query.days ?? '7'), 10) || 7));
    const equipment = req.query.equipment;
    if (equipment && !isId(equipment)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
    res.json({ success: true, data: await computeDueServices(days, equipment ? toId(equipment as string) : undefined) });
  } catch (error) {
    fail(res, error, 'Error working out services due');
  }
};

// ---- Service records ----

export const listServices = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req);
    const filter: Record<string, unknown> = {};
    equipmentQuery(req.query.equipment, filter);
    if (req.query.type) {
      if (!SERVICE_TYPES.includes(req.query.type as any)) return res.status(400).json({ success: false, message: 'Unknown service type' });
      filter.type = req.query.type;
    }
    const { from, to } = req.query;
    if (from || to) {
      if ((from && !isDay(from)) || (to && !isDay(to))) return res.status(400).json({ success: false, message: 'Dates must be YYYY-MM-DD' });
      filter.date = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    }
    const [items, total] = await Promise.all([
      ServiceRecord.find(filter)
        .populate('equipment', 'code name meterType')
        .populate('plan', 'title basis interval')
        .populate('vendor', 'name company')
        .populate('createdBy', 'name email')
        .sort({ date: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      ServiceRecord.countDocuments(filter)
    ]);
    sendPage(res, items, total, page, limit);
  } catch (error) {
    fail(res, error, 'Error fetching service records');
  }
};

// A record linked to a plan moves the plan's last-done date and reading, and takes its next due from it.
export const createService = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (!isId(body.equipment)) return res.status(400).json({ success: false, message: 'Choose a machine' });
    if (!isDay(body.date)) return res.status(400).json({ success: false, message: 'date is required (YYYY-MM-DD)' });
    if (body.date > today()) return res.status(400).json({ success: false, message: 'A service cannot be dated in the future' });
    if (!SERVICE_TYPES.includes(body.type)) return res.status(400).json({ success: false, message: `type must be one of ${SERVICE_TYPES.join(', ')}` });
    const cost = readAmount(body.cost, 'cost', 1e9);
    const meter = readAmount(body.meterReading, 'meter reading', 1e8);
    const nextMeter = readAmount(body.nextDueMeter, 'next due reading', 1e8);
    const problem = cost.error || meter.error || nextMeter.error;
    if (problem) return res.status(400).json({ success: false, message: problem });
    if (body.nextDueOn && !isDay(body.nextDueOn)) return res.status(400).json({ success: false, message: 'next due date must be YYYY-MM-DD' });
    for (const field of ['plan', 'vendor', 'breakdown'] as const) {
      if (body[field] && !isId(body[field])) return res.status(400).json({ success: false, message: `Invalid ${field} id` });
    }

    const record = await inTransaction(async session => {
      const equipment = await Equipment.findById(body.equipment).select('_id').session(session).lean();
      if (!equipment) throw new PlantError(404, 'Equipment not found');
      if (body.vendor && !(await Contact.exists({ _id: body.vendor }).session(session))) throw new PlantError(404, 'Vendor not found');
      if (body.breakdown && !(await EquipmentBreakdown.exists({ _id: body.breakdown, equipment: body.equipment }).session(session))) {
        throw new PlantError(400, 'The breakdown belongs to another machine');
      }
      let nextDueOn: string | null = body.nextDueOn || null;
      let nextDueMeter: number | null = nextMeter.value ?? null;
      if (body.plan) {
        const plan = await MaintenancePlan.findOne({ _id: body.plan, equipment: body.equipment }).session(session);
        if (!plan) throw new PlantError(400, 'The plan belongs to another machine');
        if (plan.basis === 'meter' && meter.value === undefined) throw new PlantError(400, 'Enter the meter reading for a meter-based plan');
        if (!plan.lastDoneOn || body.date >= plan.lastDoneOn) {
          plan.lastDoneOn = body.date;
          if (meter.value !== undefined) plan.lastDoneMeter = meter.value;
          scheduleNext(plan);
          plan.updatedBy = req.user!._id;
          await plan.save({ session });
        }
        nextDueOn = plan.nextDueOn ?? null;
        nextDueMeter = plan.nextDueMeter ?? null;
      }
      const [created] = await ServiceRecord.create(
        [{
          equipment: body.equipment,
          plan: body.plan || null,
          breakdown: body.breakdown || null,
          date: body.date,
          type: body.type,
          description: readText(body.description, 1000),
          meterReading: meter.value,
          cost: cost.value ?? 0,
          vendor: body.vendor || null,
          vendorName: readText(body.vendorName, 120),
          nextDueOn,
          nextDueMeter,
          createdBy: req.user!._id
        }],
        { session }
      );
      return created;
    });
    logger.info('Service recorded', { userId: String(req.user!._id), serviceId: String(record._id), equipmentId: body.equipment });
    res.status(201).json({ success: true, data: record });
  } catch (error) {
    fail(res, error, 'Error recording the service');
  }
};

export const deleteService = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid service id' });
    const record = await ServiceRecord.findById(req.params.id);
    if (!record) return res.status(404).json({ success: false, message: 'Service record not found' });
    if (record.plan) {
      return res.status(409).json({ success: false, message: 'This record moved its plan\'s due date; correct the plan instead of deleting the record' });
    }
    await record.deleteOne();
    logger.info('Service record deleted', { userId: String(req.user!._id), serviceId: req.params.id });
    res.json({ success: true, message: 'Service record deleted' });
  } catch (error) {
    fail(res, error, 'Error deleting the service record', { serviceId: req.params.id });
  }
};

// ---- Breakdown register ----

export const listBreakdowns = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req);
    const filter: Record<string, unknown> = {};
    equipmentQuery(req.query.equipment, filter);
    if (req.query.status) {
      if (!['open', 'resolved'].includes(String(req.query.status))) return res.status(400).json({ success: false, message: 'status must be open or resolved' });
      filter.status = req.query.status;
    }
    // Breakdowns tied to a project follow project access; machine-level ones are visible to all viewers
    const scope = await projectScope(req.user);
    if (scope) filter.$or = [{ project: null }, { project: { $in: scope } }];
    const [items, total] = await Promise.all([
      EquipmentBreakdown.find(filter)
        .populate('equipment', 'code name')
        .populate('project', 'name')
        .populate('reportedBy', 'name email')
        .populate('resolvedBy', 'name email')
        .sort({ reportedOn: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      EquipmentBreakdown.countDocuments(filter)
    ]);
    sendPage(res, items, total, page, limit);
  } catch (error) {
    fail(res, error, 'Error fetching breakdowns');
  }
};

export const reportBreakdown = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (!isId(body.equipment)) return res.status(400).json({ success: false, message: 'Choose a machine' });
    const reportedOn = body.reportedOn || today();
    if (!isDay(reportedOn) || reportedOn > today()) return res.status(400).json({ success: false, message: 'report date must be a past or present YYYY-MM-DD' });
    const description = readText(body.description, 1000);
    if (!description) return res.status(400).json({ success: false, message: 'Describe the breakdown' });
    if (body.project) {
      if (!isId(body.project)) return res.status(400).json({ success: false, message: 'Invalid project id' });
      await assertProjectAccess(req.user, body.project);
    }
    const breakdown = await inTransaction(async session => {
      const equipment = await Equipment.findById(body.equipment).session(session);
      if (!equipment) throw new PlantError(404, 'Equipment not found');
      if (equipment.status === 'disposed') throw new PlantError(409, 'The machine has been disposed of');
      const [created] = await EquipmentBreakdown.create(
        [{
          equipment: equipment._id,
          project: body.project || null,
          reportedOn,
          description,
          cause: readText(body.cause, 500),
          status: 'open',
          reportedBy: req.user!._id
        }],
        { session }
      );
      equipment.set({ status: 'breakdown', updatedBy: req.user!._id });
      await equipment.save({ session });
      return created;
    });
    logger.info('Breakdown reported', { userId: String(req.user!._id), breakdownId: String(breakdown._id), equipmentId: body.equipment });
    res.status(201).json({ success: true, data: breakdown });
  } catch (error) {
    fail(res, error, 'Error reporting the breakdown');
  }
};

// Resolving the last open breakdown returns the machine to service.
export const resolveBreakdown = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid breakdown id' });
    const body = req.body || {};
    const resolvedOn = body.resolvedOn || today();
    if (!isDay(resolvedOn) || resolvedOn > today()) return res.status(400).json({ success: false, message: 'resolution date must be a past or present YYYY-MM-DD' });
    const repairCost = readAmount(body.repairCost, 'repair cost', 1e9);
    if (repairCost.error) return res.status(400).json({ success: false, message: repairCost.error });
    const breakdown = await inTransaction(async session => {
      const current = await EquipmentBreakdown.findOne({ _id: req.params.id, status: 'open' }).session(session);
      if (!current) throw new PlantError(409, 'Only open breakdowns can be resolved');
      if (resolvedOn < current.reportedOn) throw new PlantError(400, 'The resolution date is before the breakdown was reported');
      current.set({
        status: 'resolved',
        resolvedOn,
        resolution: readText(body.resolution, 1000),
        repairCost: repairCost.value,
        resolvedBy: req.user!._id
      });
      await current.save({ session });
      const stillOpen = await EquipmentBreakdown.exists({ equipment: current.equipment, status: 'open' }).session(session);
      const equipment = await Equipment.findById(current.equipment).session(session);
      if (equipment && equipment.status === 'breakdown' && !stillOpen) {
        equipment.set({ ...(await returnToService(equipment._id, session)), updatedBy: req.user!._id });
        await equipment.save({ session });
      }
      return current;
    });
    logger.info('Breakdown resolved', { userId: String(req.user!._id), breakdownId: req.params.id });
    res.json({ success: true, data: breakdown });
  } catch (error) {
    fail(res, error, 'Error resolving the breakdown', { breakdownId: req.params.id });
  }
};
