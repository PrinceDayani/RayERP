//path: backend/src/controllers/taskRecurringController.ts

import { Request, Response } from 'express';
import Task from '../models/Task';
import cron from 'node-cron';
import { logger } from '../utils/logger';
import { cronOptions, exclusive } from '../utils/jobLock';
import { resolveProjectAccess } from '../middleware/projectAccess.middleware';
import { ADMIN_ROOM } from '../socket/auth.socket';

const DAY_MS = 24 * 60 * 60 * 1000;
const RECURRENCE_PATTERN = /^(daily|weekly|monthly|custom:[1-9]\d{0,2})$/;

// One period after [from]. Unrecognised stored patterns recur daily.
const addRecurrence = (pattern: string, from: Date): Date => {
  if (pattern === 'weekly') return new Date(from.getTime() + 7 * DAY_MS);
  if (pattern === 'monthly') {
    const next = new Date(from);
    next.setMonth(next.getMonth() + 1);
    return next;
  }
  const customDays = /^custom:(\d+)$/.exec(pattern);
  if (customDays && Number(customDays[1]) > 0) return new Date(from.getTime() + Number(customDays[1]) * DAY_MS);
  return new Date(from.getTime() + DAY_MS);
};

// First occurrence after [now], stepping from [from]: missed periods are skipped, not back-filled.
const nextRecurrenceAfter = (pattern: string, from: Date, now: Date): Date => {
  let next = addRecurrence(pattern, from);
  while (next <= now) next = addRecurrence(pattern, next);
  return next;
};

export const setRecurring = async (req: Request, res: Response) => {
  try {
    const { pattern, enabled } = req.body;
    
    if (typeof pattern !== 'string' || !RECURRENCE_PATTERN.test(pattern)) {
      return res.status(400).json({ message: 'Recurrence pattern must be daily, weekly, monthly or custom:<days>' });
    }
    
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });

    // Same gate as the task's project; a task outside any project belongs to its assigner and assignee.
    if (task.project) {
      const denial = await resolveProjectAccess(req.user, String(task.project));
      if (denial) return res.status(denial.status).json({ message: denial.message });
    } else if (![task.assignedTo, task.assignedBy].some(id => String(id) === String(req.user._id))) {
      return res.status(403).json({ message: 'Access denied' });
    }
    
    const isEnabled = enabled === true || enabled === 'true';
    task.isRecurring = isEnabled;
    task.recurrencePattern = pattern;
    task.nextRecurrence = isEnabled ? addRecurrence(pattern, new Date()) : undefined;
    await task.save();
    
    res.json({ success: true, task });
  } catch (error) {
    logger.error('Set recurring error:', { message: error?.message });
    res.status(500).json({ message: 'Error setting recurrence', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

/**
 * Creates one occurrence of every recurring task that has fallen due. Occurrences are ordinary
 * tasks (never recurring themselves), and each template yields at most one occurrence per period.
 */
export const processRecurringTasks = async (): Promise<number> => {
  const now = new Date();
  const templates = await Task.find({
    isRecurring: true,
    nextRecurrence: { $lte: now }
  });

  let created = 0;
  for (const template of templates) {
    const due = template.nextRecurrence!;
    const next = nextRecurrenceAfter(template.recurrencePattern || 'daily', due, now);

    // Claim the period: only the run that moves nextRecurrence on from `due` creates the
    // occurrence, so an overlapping run or a second server instance cannot duplicate it.
    const claim = await Task.updateOne(
      { _id: template._id, isRecurring: true, nextRecurrence: due },
      { $set: { nextRecurrence: next } }
    );
    if (claim.modifiedCount === 0) continue;

    const { _id, createdAt, updatedAt, subtasks, comments, timeEntries, attachments, ...taskData } = template.toObject();
    try {
      const newTask = await Task.create({
        ...taskData,
        isRecurring: false,
        recurrencePattern: undefined,
        nextRecurrence: undefined,
        isTemplate: false,
        status: 'todo',
        actualHours: 0,
        timeEntries: [],
        comments: [],
        attachments: [],
        reminderSent24h: false,
        reminderSentOnDue: false,
        reminderSentOverdue: false
      });
      created++;

      // The assignee and administrators, not every connected client.
      const { io } = await import('../server');
      io.to([ADMIN_ROOM, `user-${newTask.assignedTo}`]).emit('task:recurring:created', { originalId: template._id, newTask });
    } catch (error: any) {
      // Hand the period back so the next run retries it.
      await Task.updateOne({ _id: template._id, nextRecurrence: next }, { $set: { nextRecurrence: due } });
      logger.error('Could not create recurring task occurrence', { templateId: String(template._id), message: error?.message });
    }
  }

  logger.info('Recurring tasks processed', { templates: templates.length, created });
  return created;
};

export const initializeRecurringTasks = () => {
  // Midnight in APP_TIMEZONE, once across all server instances.
  cron.schedule('0 0 * * *', exclusive('recurring-tasks', 'day', processRecurringTasks), cronOptions());
};
