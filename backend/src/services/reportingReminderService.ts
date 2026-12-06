import ReportingSchedule from '../models/ReportingSchedule';
import DailyReport from '../models/DailyReport';
import { NotificationEmitter } from '../utils/notificationEmitter';
import { acquireJobLock, jobPeriod } from '../utils/jobLock';
import { addZonedDays, appTimezone, startOfZonedDay } from '../utils/timezoneHelper';
import { logger } from '../utils/logger';

/**
 * Reporting Reminder Service
 * Checks for overdue reports and sends notifications.
 * Can be triggered by a cron job or called manually via API. Times, weekdays and day boundaries
 * are read in APP_TIMEZONE, and each reminder or escalation goes out at most once a day however
 * often the check runs.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Wall-clock fields of [at] in APP_TIMEZONE.
const zonedClock = (at: Date) => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: appTimezone(),
      weekday: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
      .formatToParts(at)
      .map(p => [p.type, p.value])
  );
  return {
    minutes: Number(parts.hour) * 60 + Number(parts.minute),
    dayOfWeek: WEEKDAYS.indexOf(parts.weekday),
    dateOfMonth: Number(parts.day)
  };
};

type ZonedClock = ReturnType<typeof zonedClock>;

export const checkOverdueReports = async () => {
  try {
    const now = new Date();
    const clock = zonedClock(now);
    const today = jobPeriod('day', now);
    const dayStart = startOfZonedDay(now);
    const dayEnd = addZonedDays(dayStart, 1);

    const schedules = await ReportingSchedule.find({ isActive: true })
      .populate('requiredFrom.user', 'name email')
      .populate('project', 'name team managers');

    const results: { reminders: number; escalations: number } = { reminders: 0, escalations: 0 };

    for (const schedule of schedules) {
      // Check if today is a reporting day based on frequency
      if (!isReportingDay(schedule.frequency, clock, now, schedule.dueDay, schedule.dueDateOfMonth)) {
        continue;
      }

      const dueMinutes = timeToMinutes(schedule.dueTime);
      if (!Number.isFinite(dueMinutes)) continue;
      const projectId = (schedule.project as any)?._id || schedule.project;
      const projectName = (schedule.project as any)?.name;

      // Before the due time: remind those who have not reported yet
      if (clock.minutes < dueMinutes) {
        const diff = dueMinutes - clock.minutes;
        if (schedule.reminderEnabled && diff <= schedule.reminderBeforeMinutes) {
          const missing = await getMissingReporters(projectId, schedule, dayStart, dayEnd);
          for (const userId of missing) {
            if (!(await acquireJobLock(`report-reminder:${schedule._id}:${userId}`, today, DAY_MS))) continue;
            await sendNotification(
              userId,
              'Report Reminder',
              `Your daily report${projectName ? ` for ${projectName}` : ''} is due in ${diff} minutes`,
              projectId
            );
            results.reminders++;
          }
        }
        continue;
      }

      // Due time has passed: escalate once if anyone is still missing
      if (schedule.escalateOnMiss && schedule.escalateTo) {
        const missing = await getMissingReporters(projectId, schedule, dayStart, dayEnd);
        if (missing.length > 0 && (await acquireJobLock(`report-escalation:${schedule._id}`, today, DAY_MS))) {
          await sendNotification(
            schedule.escalateTo,
            'Report Overdue',
            `${missing.length} team member(s) have not submitted their report today${projectName ? ` for ${projectName}` : ''}`,
            projectId
          );
          results.escalations++;
        }
      }
    }

    return results;
  } catch (error: any) {
    logger.error('Error checking overdue reports', { message: error?.message });
    throw error;
  }
};

function isReportingDay(
  frequency: string,
  clock: ZonedClock,
  now: Date,
  dueDay?: number,
  dueDateOfMonth?: number
): boolean {
  switch (frequency) {
    case 'daily':
      return true;
    case 'weekly':
      return clock.dayOfWeek === (dueDay ?? 5); // Default Friday
    case 'bi-weekly': {
      // Every other week on the specified day
      const weekNumber = Math.floor(now.getTime() / (7 * DAY_MS));
      return clock.dayOfWeek === (dueDay ?? 5) && weekNumber % 2 === 0;
    }
    case 'monthly':
      return clock.dateOfMonth === (dueDateOfMonth ?? 28);
    default:
      return false;
  }
}

function timeToMinutes(time: string): number {
  const [hours, minutes] = String(time).split(':').map(Number);
  return hours * 60 + minutes;
}

async function getMissingReporters(projectId: any, schedule: any, dayStart: Date, dayEnd: Date): Promise<string[]> {
  // Get reports submitted today — reportedBy is now User._id
  const todayReports = await DailyReport.find({
    project: projectId,
    reportDate: { $gte: dayStart, $lt: dayEnd }
  }).select('reportedBy');

  const reportedUserIds = new Set(todayReports.map(r => r.reportedBy.toString()));

  // Required reporters from schedule, or fall back to project.team (all User refs now)
  let requiredUserIds: string[] = [];
  if (schedule.requiredFrom && schedule.requiredFrom.length > 0) {
    requiredUserIds = schedule.requiredFrom
      .map((r: any) => (typeof r.user === 'object' ? r.user?._id?.toString() : r.user?.toString()))
      .filter(Boolean);
  } else if (schedule.project?.team && schedule.project.team.length > 0) {
    requiredUserIds = schedule.project.team.map((t: any) => t.toString());
  }

  return requiredUserIds.filter(id => !reportedUserIds.has(id));
}

async function sendNotification(userId: any, title: string, message: string, projectId: any) {
  await NotificationEmitter.sendToUser(String(userId), {
    type: 'project',
    title,
    message,
    priority: title === 'Report Overdue' ? 'high' : 'medium',
    metadata: { kind: 'report', projectId: String(projectId) }
  });
}

export default { checkOverdueReports };
