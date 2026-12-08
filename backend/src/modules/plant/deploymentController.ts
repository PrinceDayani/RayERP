import { Request, Response } from 'express';
import { ClientSession, Types } from 'mongoose';
import Equipment from './Equipment';
import EquipmentDeployment from './EquipmentDeployment';
import EquipmentLog from './EquipmentLog';
import Project from '../../models/Project';
import { logger } from '../../utils/logger';
import {
  PlantError, fail, inTransaction, isDay, isId, pageParams, projectFilter, projectScope, readText,
  sendPage, syncDeploymentStatus, today
} from './plantHelpers';

const OPEN_END = '9999-12-31';

// Concurrent deploys of one machine would both pass the overlap check; writing the machine's
// document first makes the second transaction conflict and retry, and the retry sees the first.
const lockEquipment = (equipmentId: unknown, session: ClientSession) =>
  Equipment.updateOne({ _id: equipmentId }, { $set: { updatedAt: new Date() } }, { session, timestamps: false });

const assertNoOverlap = async (equipmentId: unknown, from: string, to: string | null, session: ClientSession, exclude?: unknown) => {
  const clash = await EquipmentDeployment.findOne({
    equipment: equipmentId,
    ...(exclude ? { _id: { $ne: exclude } } : {}),
    fromDate: { $lte: to || OPEN_END },
    $or: [{ toDate: null }, { toDate: { $gte: from } }]
  })
    .populate('project', 'name')
    .session(session)
    .lean();
  if (clash) {
    const projectName = (clash.project as any)?.name || 'another project';
    throw new PlantError(409, `The machine is already deployed to ${projectName} from ${clash.fromDate}${clash.toDate ? ` to ${clash.toDate}` : ' (open-ended)'}`);
  }
};

// Logs already recorded under a deployment must stay inside its dates.
const assertLogsInside = async (deploymentId: unknown, from: string, to: string | null, session: ClientSession) => {
  const outside = await EquipmentLog.countDocuments({
    deployment: deploymentId,
    $or: [{ date: { $lt: from } }, ...(to ? [{ date: { $gt: to } }] : [])]
  }).session(session);
  if (outside > 0) throw new PlantError(409, `${outside} daily log(s) fall outside those dates; move or delete them first`);
};

export const listDeployments = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req);
    const filter: Record<string, unknown> = {};
    const project = projectFilter(await projectScope(req.user), req.query.project);
    if (project) filter.project = project;
    if (req.query.equipment) {
      if (!isId(req.query.equipment)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
      filter.equipment = req.query.equipment;
    }
    if (req.query.status) {
      if (!['active', 'released'].includes(String(req.query.status))) return res.status(400).json({ success: false, message: 'status must be active or released' });
      filter.status = req.query.status;
    }
    const [items, total] = await Promise.all([
      EquipmentDeployment.find(filter)
        .populate('equipment', 'code name category')
        .populate('project', 'name')
        .populate('deployedBy', 'name email')
        .populate('releasedBy', 'name email')
        .sort({ fromDate: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      EquipmentDeployment.countDocuments(filter)
    ]);
    sendPage(res, items, total, page, limit);
  } catch (error) {
    fail(res, error, 'Error fetching deployments');
  }
};

export const deployEquipment = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    if (!isId(body.equipment)) return res.status(400).json({ success: false, message: 'Choose a machine' });
    if (!isId(body.project)) return res.status(400).json({ success: false, message: 'Choose a project' });
    if (!isDay(body.fromDate)) return res.status(400).json({ success: false, message: 'from date is required (YYYY-MM-DD)' });
    const toDate = body.toDate ? body.toDate : null;
    if (toDate && !isDay(toDate)) return res.status(400).json({ success: false, message: 'to date must be YYYY-MM-DD' });
    if (toDate && toDate < body.fromDate) return res.status(400).json({ success: false, message: 'The to date is before the from date' });

    const project = await Project.findById(body.project).select('status').lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    if (['cancelled', 'archived'].includes(project.status)) return res.status(400).json({ success: false, message: `The project is ${project.status}` });

    const deployment = await inTransaction(async session => {
      const equipment = await Equipment.findById(body.equipment).select('status').session(session).lean();
      if (!equipment) throw new PlantError(404, 'Equipment not found');
      if (equipment.status === 'disposed') throw new PlantError(409, 'The machine has been disposed of');
      await lockEquipment(body.equipment, session);
      await assertNoOverlap(body.equipment, body.fromDate, toDate, session);
      const [created] = await EquipmentDeployment.create(
        [{
          equipment: body.equipment,
          project: body.project,
          site: readText(body.site, 120),
          fromDate: body.fromDate,
          toDate,
          remarks: readText(body.remarks, 500),
          status: 'active',
          deployedBy: req.user!._id
        }],
        { session }
      );
      await syncDeploymentStatus(body.equipment, session);
      return created;
    });
    logger.info('Equipment deployed', { userId: String(req.user!._id), deploymentId: String(deployment._id), equipmentId: body.equipment, projectId: body.project });
    res.status(201).json({ success: true, data: deployment });
  } catch (error) {
    fail(res, error, 'Error deploying equipment');
  }
};

export const updateDeployment = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid deployment id' });
    const body = req.body || {};
    const deployment = await inTransaction(async session => {
      const existing = await EquipmentDeployment.findById(req.params.id).session(session);
      if (!existing) throw new PlantError(404, 'Deployment not found');
      const fromDate = body.fromDate !== undefined ? body.fromDate : existing.fromDate;
      const toDate = body.toDate !== undefined ? body.toDate || null : existing.toDate || null;
      if (!isDay(fromDate)) throw new PlantError(400, 'from date must be YYYY-MM-DD');
      if (toDate && !isDay(toDate)) throw new PlantError(400, 'to date must be YYYY-MM-DD');
      if (toDate && toDate < fromDate) throw new PlantError(400, 'The to date is before the from date');
      if (existing.status === 'released' && !toDate) throw new PlantError(400, 'A released deployment needs an end date');
      await lockEquipment(existing.equipment, session);
      await assertNoOverlap(existing.equipment, fromDate, toDate, session, existing._id);
      await assertLogsInside(existing._id, fromDate, toDate, session);
      existing.set({ fromDate, toDate });
      if (body.site !== undefined) existing.site = readText(body.site, 120);
      if (body.remarks !== undefined) existing.remarks = readText(body.remarks, 500);
      await existing.save({ session });
      await syncDeploymentStatus(existing.equipment, session);
      return existing;
    });
    logger.info('Deployment updated', { userId: String(req.user!._id), deploymentId: req.params.id });
    res.json({ success: true, data: deployment });
  } catch (error) {
    fail(res, error, 'Error updating the deployment', { deploymentId: req.params.id });
  }
};

// Release ends the deployment on the given day (today by default) and frees the machine.
export const releaseDeployment = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid deployment id' });
    const releaseOn = req.body?.toDate || today();
    if (!isDay(releaseOn)) return res.status(400).json({ success: false, message: 'release date must be YYYY-MM-DD' });
    const deployment = await inTransaction(async session => {
      const existing = await EquipmentDeployment.findById(req.params.id).session(session);
      if (!existing) throw new PlantError(404, 'Deployment not found');
      if (existing.status === 'released') throw new PlantError(409, 'The deployment has already been released');
      if (releaseOn < existing.fromDate) throw new PlantError(400, 'The release date is before the deployment started');
      await lockEquipment(existing.equipment, session);
      await assertNoOverlap(existing.equipment, existing.fromDate, releaseOn, session, existing._id);
      await assertLogsInside(existing._id, existing.fromDate, releaseOn, session);
      existing.set({ toDate: releaseOn, status: 'released', releasedBy: req.user!._id, releasedAt: new Date() });
      if (req.body?.remarks !== undefined) existing.remarks = readText(req.body.remarks, 500);
      await existing.save({ session });
      await syncDeploymentStatus(existing.equipment, session);
      return existing;
    });
    logger.info('Equipment released', { userId: String(req.user!._id), deploymentId: req.params.id, releaseOn });
    res.json({ success: true, data: deployment });
  } catch (error) {
    fail(res, error, 'Error releasing the deployment', { deploymentId: req.params.id });
  }
};

// A deployment entered by mistake can be removed while it has no logs.
export const deleteDeployment = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid deployment id' });
    await inTransaction(async session => {
      const existing = await EquipmentDeployment.findById(req.params.id).session(session);
      if (!existing) throw new PlantError(404, 'Deployment not found');
      const logs = await EquipmentLog.countDocuments({ deployment: existing._id }).session(session);
      if (logs > 0) throw new PlantError(409, `${logs} daily log(s) are recorded under this deployment; release it instead`);
      const equipmentId = existing.equipment as Types.ObjectId;
      await existing.deleteOne({ session });
      await syncDeploymentStatus(equipmentId, session);
    });
    logger.info('Deployment deleted', { userId: String(req.user!._id), deploymentId: req.params.id });
    res.json({ success: true, message: 'Deployment deleted' });
  } catch (error) {
    fail(res, error, 'Error deleting the deployment', { deploymentId: req.params.id });
  }
};
