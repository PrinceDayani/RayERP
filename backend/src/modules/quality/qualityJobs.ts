import cron from 'node-cron';
import MaterialTest from './tests/MaterialTest';
import NonConformanceReport from './ncr/NonConformanceReport';
import { flagExpiredPermits, remindOverdueSafetyActions } from '../safety/safetyJobs';
import { addZonedDays, startOfZonedDay } from '../../utils/timezoneHelper';
import { cronOptions, exclusive } from '../../utils/jobLock';
import { logger } from '../../utils/logger';
import { notify, projectRecipients } from './shared/notify';

const MAX_RECORDS = 5000;

type Tally = { today: number; overdue: number };

const bump = (map: Map<string, Tally>, userId: string, key: keyof Tally) => {
  const tally = map.get(userId) ?? { today: 0, overdue: 0 };
  tally[key] += 1;
  map.set(userId, tally);
};

const phrase = ({ today, overdue }: Tally, noun: string) =>
  [today ? `${today} ${noun} due today` : '', overdue ? `${overdue} overdue` : ''].filter(Boolean).join(', ');

/**
 * Material-test lines (cube ages) due today or overdue and not yet recorded: one summary per
 * quality user who can see the project, and to the person who recorded the test.
 */
export const remindDueTests = async () => {
  const today = startOfZonedDay();
  const tomorrow = addZonedDays(today, 1);
  const tests = await MaterialTest.find({ rows: { $elemMatch: { dueDate: { $lt: tomorrow }, testedOn: { $exists: false } } } })
    .select('project createdBy rows.dueDate rows.testedOn')
    .limit(MAX_RECORDS)
    .lean();
  if (!tests.length) return;
  const recipientsFor = await projectRecipients(['quality.inspect', 'quality.manage'], 'quality.manage');
  const perUser = new Map<string, Tally>();
  for (const test of tests) {
    const pending = test.rows.filter(r => r.dueDate && !r.testedOn && r.dueDate < tomorrow);
    const users = new Set([...recipientsFor(test.project), String(test.createdBy)]);
    for (const row of pending) {
      const key: keyof Tally = row.dueDate! >= today ? 'today' : 'overdue';
      users.forEach(id => bump(perUser, id, key));
    }
  }
  for (const [userId, tally] of perUser) {
    await notify([userId], {
      type: tally.overdue ? 'warning' : 'info',
      priority: tally.overdue ? 'high' : 'medium',
      title: 'Material tests due',
      message: `${phrase(tally, 'test age(s)')}. Record the lab readings.`,
      actionUrl: `/dashboard/quality/tests?due=${tally.overdue ? 'overdue' : 'today'}`,
      metadata: { kind: 'quality-tests-due', ...tally }
    });
  }
  logger.info('Material test reminders sent', { tests: tests.length, users: perUser.size });
};

/** NCR actions past their due date: a summary to each action owner and to each NCR's raiser. */
export const remindOverdueNcrActions = async () => {
  const today = startOfZonedDay();
  const ncrs = await NonConformanceReport.find({
    status: { $ne: 'closed' },
    actions: { $elemMatch: { status: 'open', dueDate: { $lt: today } } }
  })
    .select('raisedBy actions.owner actions.status actions.dueDate')
    .limit(MAX_RECORDS)
    .lean();
  if (!ncrs.length) return;
  const owners = new Map<string, number>();
  const raisers = new Map<string, number>();
  for (const ncr of ncrs) {
    const overdue = ncr.actions.filter(a => a.status === 'open' && a.dueDate < today);
    overdue.forEach(a => owners.set(String(a.owner), (owners.get(String(a.owner)) ?? 0) + 1));
    raisers.set(String(ncr.raisedBy), (raisers.get(String(ncr.raisedBy)) ?? 0) + 1);
  }
  for (const [userId, count] of owners) {
    await notify([userId], {
      type: 'warning',
      priority: 'high',
      title: 'Overdue NCR actions',
      message: `${count} corrective or preventive action(s) assigned to you are past their due date.`,
      actionUrl: '/dashboard/quality/ncrs?mine=actions&overdue=true',
      metadata: { kind: 'ncr-actions-overdue', count }
    });
  }
  for (const [userId, count] of raisers) {
    await notify([userId], {
      type: 'warning',
      title: 'NCRs with overdue actions',
      message: `${count} NCR(s) you raised have actions past their due date.`,
      actionUrl: '/dashboard/quality/ncrs?overdue=true',
      metadata: { kind: 'ncr-raised-overdue', count }
    });
  }
  logger.info('NCR overdue reminders sent', { ncrs: ncrs.length, owners: owners.size });
};

/**
 * Daily quality and safety reminders in APP_TIMEZONE, each run once across instances: material
 * tests due (08:00), overdue NCR actions (08:05), permits open past validity (08:10) and overdue
 * safety actions (08:15).
 */
export const startQualitySafetyJobs = (): void => {
  cron.schedule('0 8 * * *', exclusive('quality-tests-due', 'day', remindDueTests), cronOptions());
  cron.schedule('5 8 * * *', exclusive('quality-ncr-actions-overdue', 'day', remindOverdueNcrActions), cronOptions());
  cron.schedule('10 8 * * *', exclusive('safety-permits-expired', 'day', flagExpiredPermits), cronOptions());
  cron.schedule('15 8 * * *', exclusive('safety-actions-overdue', 'day', remindOverdueSafetyActions), cronOptions());
  logger.info('Quality and safety jobs scheduled: daily reminders from 08:00');
};
