//path: backend/src/utils/taskReminders.ts

import cron from 'node-cron';
import Task from '../models/Task';
import { NotificationEmitter } from './notificationEmitter';
import { logger } from './logger';
import { cronOptions, exclusive } from './jobLock';

type ReminderFlag = 'reminderSent24h' | 'reminderSentOnDue' | 'reminderSentOverdue';

/**
 * Sends one reminder per task. The flag is set before sending (and only by the caller that
 * flips it), so a second instance, an overlapping run or a restart never repeats a reminder.
 */
const sendOnce = async (tasks: any[], flag: ReminderFlag, send: (task: any) => Promise<void>): Promise<number> => {
  let sent = 0;
  for (const task of tasks) {
    const claim = await Task.updateOne({ _id: task._id, [flag]: false }, { $set: { [flag]: true } });
    if (claim.modifiedCount === 0) continue;
    try {
      await send(task);
      sent++;
    } catch (error: any) {
      // Hand the reminder back so the next run tries again.
      await Task.updateOne({ _id: task._id }, { $set: { [flag]: false } });
      logger.error('Task reminder failed', { taskId: String(task._id), flag, message: error?.message });
    }
  }
  return sent;
};

export const sendTaskReminders = async () => {
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  // 24h before reminders
  const tasks24h = await Task.find({
    dueDate: { $gte: now, $lte: tomorrow },
    status: { $nin: ['completed', 'blocked'] },
    reminderSent24h: false
  }).populate('assignedTo project');
  const dueSoon = await sendOnce(tasks24h, 'reminderSent24h', task => NotificationEmitter.taskDueSoon(task));

  // Due date reminders
  const tasksDue = await Task.find({
    dueDate: { $gte: now, $lte: new Date(now.getTime() + 60 * 60 * 1000) },
    status: { $nin: ['completed', 'blocked'] },
    reminderSentOnDue: false
  }).populate('assignedTo project');
  const dueNow = await sendOnce(tasksDue, 'reminderSentOnDue', task => NotificationEmitter.taskDueToday(task));

  // Overdue reminders
  const tasksOverdue = await Task.find({
    dueDate: { $lt: now },
    status: { $nin: ['completed', 'blocked'] },
    reminderSentOverdue: false
  }).populate('assignedTo project');
  const overdue = await sendOnce(tasksOverdue, 'reminderSentOverdue', task => NotificationEmitter.taskOverdue(task));

  logger.info('Task reminders sent', { dueSoon, dueNow, overdue });
};

export const initializeTaskReminders = () => {
  // Every hour (APP_TIMEZONE), once across all server instances
  cron.schedule('0 * * * *', exclusive('task-reminders', 'hour', sendTaskReminders), cronOptions());
};
