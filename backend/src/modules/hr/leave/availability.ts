import Leave, { HalfDay, LeaveType } from './Leave';
import Holiday from '../../organization/holidays/Holiday';
import { isWeeklyOff, resolveRulesForEmployee } from '../../organization/workSchedule/scheduleService';

/** Why someone is not expected at work on a day. Leave wins over a holiday, a holiday over a weekly off. */
export type Away =
  | { kind: 'leave'; leaveType: LeaveType; halfDay?: HalfDay }
  | { kind: 'holiday'; name: string }
  | { kind: 'weekly_off' };

type ScheduledEmployee = {
  _id: unknown;
  workSchedule?: unknown;
  department?: string;
  departments?: string[];
};

/**
 * Employees among [employees] who are on approved leave, on a public holiday or on a weekly off on
 * [key] (YYYY-MM-DD in the business timezone). Pass `workSchedule department departments` on each
 * employee: everyone with the same values follows the same timings, so the timings are resolved
 * once per such group rather than once per person.
 */
export const awayOn = async (employees: ScheduledEmployee[], key: string): Promise<Map<string, Away>> => {
  const away = new Map<string, Away>();
  if (employees.length === 0) return away;

  // Leave dates are stored as UTC midnight of their calendar day.
  const day = new Date(key);
  const [leaves, holiday] = await Promise.all([
    Leave.find({
      employee: { $in: employees.map(e => e._id) },
      status: 'approved',
      startDate: { $lte: day },
      endDate: { $gte: day }
    }).select('employee leaveType halfDay').lean(),
    Holiday.findOne({ date: key, type: 'public' }).select('name').lean()
  ]);
  for (const leave of leaves) {
    away.set(String(leave.employee), { kind: 'leave', leaveType: leave.leaveType, halfDay: leave.halfDay });
  }

  const rest = employees.filter(e => !away.has(String(e._id)));
  if (holiday) {
    rest.forEach(e => away.set(String(e._id), { kind: 'holiday', name: holiday.name }));
    return away;
  }

  const groups = new Map<string, ScheduledEmployee[]>();
  for (const employee of rest) {
    const group = [String(employee.workSchedule ?? ''), ...(employee.departments ?? []), employee.department ?? ''].join('|');
    groups.set(group, [...(groups.get(group) ?? []), employee]);
  }
  await Promise.all(
    [...groups.values()].map(async members => {
      if (isWeeklyOff(await resolveRulesForEmployee(members[0]._id), key)) {
        members.forEach(e => away.set(String(e._id), { kind: 'weekly_off' }));
      }
    })
  );
  return away;
};
