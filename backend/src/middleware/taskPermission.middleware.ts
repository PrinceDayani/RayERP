import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Task from '../models/Task';
import Project from '../models/Project';
import { logger } from '../utils/logger';
import { hasPermission, isAdmin } from '../utils/effectivePermissions';
import { getAccessibleProjectIdsForUser, resolveProjectAccess } from './projectAccess.middleware';

const MAX_BULK_TASKS = 500;

const isAssignedToTask = async (userId: string, taskId: string): Promise<boolean> => {
  const task = await Task.findById(taskId);
  if (!task) return false;

  if (task.assignedTo && task.assignedTo.toString() === userId) {
    return true;
  }

  const project = await Project.findById(task.project);
  return !!(
    project?.team?.some(m => m.toString() === userId) ||
    project?.managers?.some(m => m.toString() === userId) ||
    project?.owner?.toString() === userId
  );
};

/**
 * Administrators pass. Users assigned to the task (or on its project) pass. Everyone else needs
 * `permission` from their role or departments, and with `requiresAssignment` an assignment too.
 */
export const requireTaskPermission = (permission: string, requiresAssignment = false) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) return res.status(401).json({ message: 'Authentication required' });

      if (await isAdmin(req.user)) return next();

      const userId = req.user._id.toString();
      const taskId = req.params.id;

      if (taskId && (await isAssignedToTask(userId, taskId))) return next();

      if (!(await hasPermission(req.user, permission))) {
        return res.status(403).json({ message: 'Insufficient permissions', required: permission });
      }

      if (requiresAssignment && taskId) {
        return res.status(403).json({
          message: 'Assignment required for this operation',
          required: 'Task or project assignment'
        });
      }

      next();
    } catch (error: any) {
      logger.error('Task permission error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};

/**
 * Mongo filter limiting tasks to those the user may see: every task for administrators and
 * holders of tasks.view_all; otherwise tasks assigned to or by them, plus the tasks of the
 * projects they can access.
 */
export const taskScopeFilter = async (user: any): Promise<Record<string, any>> => {
  if ((await isAdmin(user)) || (await hasPermission(user, 'tasks.view_all'))) return {};
  const access = await getAccessibleProjectIdsForUser(user);
  if (access.all) return {};
  return { $or: [{ assignedTo: user._id }, { assignedBy: user._id }, { project: { $in: access.ids } }] };
};

/**
 * Validates the ids of a bulk task request and checks the user may change every task:
 * administrators may change any; others only tasks assigned to or by them, or whose project
 * they can access. Returns the ids, or the status and message to refuse with.
 */
export const resolveBulkTaskAccess = async (
  user: any,
  taskIds: unknown
): Promise<{ ids: mongoose.Types.ObjectId[] } | { status: number; message: string }> => {
  if (!Array.isArray(taskIds) || taskIds.length === 0) return { status: 400, message: 'Task IDs required' };
  if (taskIds.length > MAX_BULK_TASKS) return { status: 400, message: `At most ${MAX_BULK_TASKS} tasks per request` };
  if (!taskIds.every(id => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id))) {
    return { status: 400, message: 'Invalid task id' };
  }

  const ids = Array.from(new Set(taskIds as string[])).map(id => new mongoose.Types.ObjectId(id));
  const tasks = await Task.find({ _id: { $in: ids } }).select('project assignedTo assignedBy').lean();
  if (tasks.length !== ids.length) return { status: 404, message: 'One or more tasks were not found' };

  if (await isAdmin(user)) return { ids };

  const uid = user._id.toString();
  const projectAllowed = new Map<string, boolean>();
  for (const task of tasks as any[]) {
    if (task.assignedTo?.toString() === uid || task.assignedBy?.toString() === uid) continue;
    const projectId = task.project?.toString();
    if (!projectId) return { status: 403, message: 'Access denied to one or more tasks' };
    if (!projectAllowed.has(projectId)) {
      projectAllowed.set(projectId, (await resolveProjectAccess(user, projectId)) === null);
    }
    if (!projectAllowed.get(projectId)) return { status: 403, message: 'Access denied to one or more tasks' };
  }
  return { ids };
};

/** Rejects unless the user may access the task named by req.params.id (see resolveBulkTaskAccess). */
export const requireTaskAccess = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) return res.status(401).json({ message: 'Authentication required' });
    const access = await resolveBulkTaskAccess(req.user, [req.params.id]);
    if ('status' in access) return res.status(access.status).json({ message: access.message });
    next();
  } catch (error: any) {
    logger.error('Task access check failed', { message: error?.message });
    res.status(500).json({ message: 'Internal server error' });
  }
};

/** A new task attached to a project needs access to that project. */
export const requireNewTaskProjectAccess = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const projectId = req.body?.project;
    if (!projectId) return next();
    if (!mongoose.Types.ObjectId.isValid(String(projectId))) {
      return res.status(400).json({ message: 'Invalid project id' });
    }
    const denial = await resolveProjectAccess(req.user, String(projectId));
    if (denial) return res.status(denial.status).json({ message: denial.message });
    next();
  } catch (error: any) {
    logger.error('New task project access check failed', { message: error?.message });
    res.status(500).json({ message: 'Internal server error' });
  }
};
