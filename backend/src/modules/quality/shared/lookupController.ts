import { Request, Response } from 'express';
import Project from '../../../models/Project';
import BOQ from '../../../models/BOQ';
import User from '../../../models/User';
import Employee from '../../hr/employees/Employee';
import { assertProjectAccess, projectScope } from './access';
import { escapeRegex, handle, pageOf, paramId, queryString } from './http';

// Pickers for the quality and safety forms. Each router mounts these behind its own view permission.

/** Projects the caller can record against, by name. */
export const listProjectOptions = (managePermission: string) =>
  handle('load projects', async (req: Request, res: Response) => {
    const scope = await projectScope(req.user, managePermission);
    const q = queryString(req, 'q');
    const { limit } = pageOf(req);
    const filter: Record<string, unknown> = scope === 'all' ? {} : { _id: { $in: scope } };
    if (q) filter.name = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    const projects = await Project.find(filter).select('name status').sort({ name: 1 }).limit(limit).lean();
    res.json({ success: true, data: projects });
  });

/** Owner, managers and team of a project, for inspector, receiver and action-owner pickers. */
export const listProjectPeople = (managePermission: string) =>
  handle('load project people', async (req: Request, res: Response) => {
    const projectId = paramId(req, 'projectId');
    await assertProjectAccess(req.user, projectId, managePermission);
    const project = await Project.findById(projectId).select('owner managers team').lean();
    if (!project) return res.status(404).json({ success: false, message: 'Project not found' });
    const ids = [project.owner, ...(project.managers || []), ...(project.team || [])].filter(Boolean);
    const people = await User.find({ _id: { $in: ids }, status: 'active' }).select('name email').sort({ name: 1 }).lean();
    res.json({ success: true, data: people });
  });

/** Items of the project's latest BOQ version, read-only, for linking an ITP activity. */
export const listBoqItems = (managePermission: string) =>
  handle('load BOQ items', async (req: Request, res: Response) => {
    const projectId = paramId(req, 'projectId');
    await assertProjectAccess(req.user, projectId, managePermission);
    const boq = await BOQ.findOne({ project: projectId }).sort({ version: -1 }).select('version status items._id items.itemCode items.description items.unit').lean();
    const q = queryString(req, 'q')?.toLowerCase().slice(0, 100);
    const { limit } = pageOf(req);
    const items = (boq?.items || [])
      .filter((item: any) => !q || `${item.itemCode} ${item.description}`.toLowerCase().includes(q))
      .slice(0, limit)
      .map((item: any) => ({ boq: boq!._id, itemId: item._id, itemCode: item.itemCode, description: item.description, unit: item.unit }));
    res.json({ success: true, data: items, boq: boq ? { _id: boq._id, version: boq.version, status: boq.status } : null });
  });

/** Active employees by name or employee code, for PPE issues and toolbox-talk attendance. */
export const listEmployeeOptions = handle('load employees', async (req: Request, res: Response) => {
  const q = queryString(req, 'q')?.slice(0, 100);
  const { limit } = pageOf(req);
  const filter: Record<string, unknown> = { status: 'active' };
  if (q) {
    const pattern = { $regex: escapeRegex(q), $options: 'i' };
    filter.$or = [{ firstName: pattern }, { lastName: pattern }, { employeeId: pattern }];
  }
  const employees = await Employee.find(filter).select('employeeId firstName lastName').sort({ firstName: 1 }).limit(limit).lean();
  res.json({ success: true, data: employees });
});
