import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Task from '../models/Task';
import { logger } from '../utils/logger';
import { resolveBulkTaskAccess } from '../middleware/taskPermission.middleware';
import { emitToTaskAudience } from '../middleware/projectAccess.middleware';

const AUDIENCE_FIELDS = 'project assignedTo assignedBy watchers';

// Validates the request's task ids and the caller's access to each task; replies on refusal.
const authorizedTaskIds = async (req: Request, res: Response): Promise<mongoose.Types.ObjectId[] | null> => {
  const access = await resolveBulkTaskAccess(req.user, req.body?.taskIds);
  if ('status' in access) {
    res.status(access.status).json({ message: access.message });
    return null;
  }
  return access.ids;
};

export const bulkDelete = async (req: Request, res: Response) => {
  try {
    const taskIds = await authorizedTaskIds(req, res);
    if (!taskIds) return;
    
    // Resolve who hears about it before the tasks are gone.
    const audience = await Task.find({ _id: { $in: taskIds } }).select(AUDIENCE_FIELDS).lean();
    const result = await Task.deleteMany({ _id: { $in: taskIds } });
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, audience, 'tasks:bulk:deleted', { taskIds, count: result.deletedCount });
    
    res.json({ success: true, deletedCount: result.deletedCount });
  } catch (error) {
    logger.error('Bulk delete error:', { message: error?.message });
    res.status(500).json({ message: 'Error bulk deleting tasks', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const bulkAssign = async (req: Request, res: Response) => {
  try {
    const { assignedTo } = req.body;
    
    if (!assignedTo || !mongoose.Types.ObjectId.isValid(String(assignedTo))) {
      return res.status(400).json({ message: 'A valid assignee is required' });
    }

    const taskIds = await authorizedTaskIds(req, res);
    if (!taskIds) return;
    
    // Previous assignees are told too, so the tasks leave their lists.
    const previous = await Task.find({ _id: { $in: taskIds } }).select(AUDIENCE_FIELDS).lean();
    await Task.updateMany(
      { _id: { $in: taskIds } },
      { assignedTo }
    );
    
    const tasks = await Task.find({ _id: { $in: taskIds } })
      .populate('assignedTo', 'name email');
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, [...previous, ...tasks], 'tasks:bulk:assigned', { taskIds, assignedTo });
    
    res.json({ success: true, tasks });
  } catch (error) {
    logger.error('Bulk assign error:', { message: error?.message });
    res.status(500).json({ message: 'Error bulk assigning tasks', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const bulkStatusChange = async (req: Request, res: Response) => {
  try {
    const { status } = req.body;
    
    const validStatuses = ['todo', 'in-progress', 'review', 'completed', 'blocked'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ message: 'Invalid status' });
    }

    const taskIds = await authorizedTaskIds(req, res);
    if (!taskIds) return;
    
    await Task.updateMany(
      { _id: { $in: taskIds } },
      { status }
    );
    
    const tasks = await Task.find({ _id: { $in: taskIds } });
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, tasks, 'tasks:bulk:status:changed', { taskIds, status });
    
    res.json({ success: true, tasks });
  } catch (error) {
    logger.error('Bulk status change error:', { message: error?.message });
    res.status(500).json({ message: 'Error changing task statuses', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const bulkPriorityChange = async (req: Request, res: Response) => {
  try {
    const { priority } = req.body;
    
    const validPriorities = ['low', 'medium', 'high', 'critical'];
    if (!validPriorities.includes(priority)) {
      return res.status(400).json({ message: 'Invalid priority' });
    }

    const taskIds = await authorizedTaskIds(req, res);
    if (!taskIds) return;
    
    await Task.updateMany(
      { _id: { $in: taskIds } },
      { priority }
    );
    
    const tasks = await Task.find({ _id: { $in: taskIds } });
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, tasks, 'tasks:bulk:priority:changed', { taskIds, priority });
    
    res.json({ success: true, tasks });
  } catch (error) {
    logger.error('Bulk priority change error:', { message: error?.message });
    res.status(500).json({ message: 'Error changing task priorities', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const bulkAddTags = async (req: Request, res: Response) => {
  try {
    const { tags } = req.body;
    
    if (!Array.isArray(tags) || !tags.length) {
      return res.status(400).json({ message: 'Tags required' });
    }

    const taskIds = await authorizedTaskIds(req, res);
    if (!taskIds) return;
    
    const tasks = await Task.find({ _id: { $in: taskIds } });
    
    for (const task of tasks) {
      for (const tag of tags) {
        if (!task.tags.some(t => t.name === tag.name)) {
          task.tags.push({ name: tag.name, color: tag.color || '#3b82f6' });
        }
      }
      await task.save();
    }
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, tasks, 'tasks:bulk:tags:added', { taskIds, tags });
    
    res.json({ success: true, tasks });
  } catch (error) {
    logger.error('Bulk add tags error:', { message: error?.message });
    res.status(500).json({ message: 'Error adding tags to tasks', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const bulkSetDueDate = async (req: Request, res: Response) => {
  try {
    const { dueDate } = req.body;
    
    if (!dueDate || isNaN(new Date(dueDate).getTime())) {
      return res.status(400).json({ message: 'A valid due date is required' });
    }

    const taskIds = await authorizedTaskIds(req, res);
    if (!taskIds) return;
    
    await Task.updateMany(
      { _id: { $in: taskIds } },
      { dueDate: new Date(dueDate) }
    );
    
    const tasks = await Task.find({ _id: { $in: taskIds } });
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, tasks, 'tasks:bulk:dueDate:set', { taskIds, dueDate });
    
    res.json({ success: true, tasks });
  } catch (error) {
    logger.error('Bulk set due date error:', { message: error?.message });
    res.status(500).json({ message: 'Error setting due dates', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const bulkClone = async (req: Request, res: Response) => {
  try {
    const taskIds = await authorizedTaskIds(req, res);
    if (!taskIds) return;
    
    const tasks = await Task.find({ _id: { $in: taskIds } });
    const clonedTasks = [];
    
    for (const task of tasks) {
      const { _id, createdAt, updatedAt, ...taskData } = task.toObject();
      const cloned = new Task({ 
        ...taskData, 
        title: `${taskData.title} (Copy)`,
        status: 'todo',
        actualHours: 0,
        timeEntries: [],
        comments: []
      });
      await cloned.save();
      clonedTasks.push(cloned);
    }
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, clonedTasks, 'tasks:bulk:cloned', { originalIds: taskIds, clonedTasks });
    
    res.json({ success: true, clonedTasks });
  } catch (error) {
    logger.error('Bulk clone error:', { message: error?.message });
    res.status(500).json({ message: 'Error cloning tasks', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};
