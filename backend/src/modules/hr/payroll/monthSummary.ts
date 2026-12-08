import { Types } from 'mongoose';
import Attendance from '../attendance/Attendance';
import Leave, { LeaveType } from '../leave/Leave';
import { dayKey, isWeeklyOff, publicHolidayKeys, ScheduleRules } from '../../organization/workSchedule/scheduleService';
import { zonedTimeToUtc } from '../../../utils/timezoneHelper';
import { DayCounts } from './payrollCalculator';
import { dateToKey, daysInMonth, keyToDate, monthEndKey, monthStartKey, nextKey } from './payrollHelpers';

// How a month's attendance becomes payroll days.
//
// Counted attendance: records with approvalStatus 'approved' or 'auto-approved'. Pending and
// rejected records are ignored. Status 'present' and 'late' count one day, 'half-day' half a day,
// 'absent' none. Attendance days are stored as midnight in APP_TIMEZONE, so they are keyed with
// dayKey in that zone.
//
// Counted leave: status 'approved'. A leave type in PayrollSettings.unpaidLeaveTypes is loss of
// pay; any other type is paid. Leave only matters on working days (weekly offs and public
// holidays are paid anyway) and only for the part of the day not already marked present.
//
// Working days skip the employee's weekly offs (their shift, department or general timings via
// scheduleService) and public holidays. LOP = working days - present - paid leave, never below 0.
// With PayrollSettings.unmarkedDays = 'present', a working day with no counted attendance and no
// leave is treated as present instead of as loss of pay.

export const COUNTED_APPROVALS = ['approved', 'auto-approved'];

const DAY_VALUE: Record<string, number> = { present: 1, late: 1, 'half-day': 0.5, absent: 0 };

export interface MonthWindow {
  year: number;
  month: number;
  startKey: string;
  endKey: string;
  calendarDays: number;
  holidays: Set<string>;
}

export const loadMonthWindow = async (year: number, month: number): Promise<MonthWindow> => {
  const startKey = monthStartKey(year, month);
  const endKey = monthEndKey(year, month);
  return {
    year,
    month,
    startKey,
    endKey,
    calendarDays: daysInMonth(year, month),
    holidays: await publicHolidayKeys(startKey, endKey),
  };
};

/** Counted attendance per employee: employee id -> day key -> day value. */
export const loadAttendance = async (employeeIds: Types.ObjectId[], window: MonthWindow) => {
  const from = zonedTimeToUtc(window.year, window.month, 1);
  const to = zonedTimeToUtc(window.year, window.month + 1, 1);
  const records = await Attendance.find({
    employee: { $in: employeeIds },
    date: { $gte: from, $lt: to },
    approvalStatus: { $in: COUNTED_APPROVALS },
  }).select('employee date status').lean();

  const byEmployee = new Map<string, Map<string, number>>();
  for (const r of records) {
    const id = String(r.employee);
    if (!byEmployee.has(id)) byEmployee.set(id, new Map());
    byEmployee.get(id)!.set(dayKey(r.date), DAY_VALUE[r.status] ?? 0);
  }
  return byEmployee;
};

/** Approved leave per employee: employee id -> day key -> leave type. */
export const loadLeaves = async (employeeIds: Types.ObjectId[], window: MonthWindow) => {
  const leaves = await Leave.find({
    employee: { $in: employeeIds },
    status: 'approved',
    startDate: { $lte: keyToDate(window.endKey) },
    endDate: { $gte: keyToDate(window.startKey) },
  }).select('employee leaveType startDate endDate').lean();

  const byEmployee = new Map<string, Map<string, LeaveType>>();
  for (const l of leaves) {
    const id = String(l.employee);
    if (!byEmployee.has(id)) byEmployee.set(id, new Map());
    const days = byEmployee.get(id)!;
    // Leave dates are stored as UTC midnight of their YYYY-MM-DD day (see leaveController).
    const first = dateToKey(l.startDate) < window.startKey ? window.startKey : dateToKey(l.startDate);
    const last = dateToKey(l.endDate) > window.endKey ? window.endKey : dateToKey(l.endDate);
    for (let key = first; key <= last; key = nextKey(key)) days.set(key, l.leaveType);
  }
  return byEmployee;
};

export interface SummaryInput {
  rules: ScheduleRules;
  window: MonthWindow;
  hireDate?: Date | null;
  relievingDate?: Date | null;
  attendance?: Map<string, number>;
  leaves?: Map<string, LeaveType>;
  unpaidLeaveTypes: Set<string>;
  unmarkedDays: 'lop' | 'present';
}

/** The month's day counts for one employee, or null when they were not employed in it. */
export const summariseMonth = (input: SummaryInput): DayCounts | null => {
  const { rules, window, attendance, leaves } = input;
  const hireKey = input.hireDate ? dayKey(input.hireDate) : window.startKey;
  const relievingKey = input.relievingDate ? dayKey(input.relievingDate) : window.endKey;
  const fromKey = hireKey > window.startKey ? hireKey : window.startKey;
  const toKey = relievingKey < window.endKey ? relievingKey : window.endKey;
  if (fromKey > toKey) return null;

  const counts: DayCounts = {
    calendarDays: window.calendarDays,
    employmentDays: 0,
    weeklyOffs: 0,
    holidays: 0,
    workingDays: 0,
    presentDays: 0,
    halfDays: 0,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
    computedLopDays: 0,
    offDaysWorked: 0,
  };

  for (let key = fromKey; key <= toKey; key = nextKey(key)) {
    counts.employmentDays++;
    const marked = attendance?.get(key);
    if (isWeeklyOff(rules, key) || window.holidays.has(key)) {
      if (isWeeklyOff(rules, key)) counts.weeklyOffs++;
      else counts.holidays++;
      if (marked) counts.offDaysWorked += marked;
      continue;
    }

    counts.workingDays++;
    const leaveType = leaves?.get(key);
    let present = marked ?? 0;
    if (marked === undefined && !leaveType && input.unmarkedDays === 'present') present = 1;
    if (marked === 0.5) counts.halfDays++;
    counts.presentDays += present;

    const rest = 1 - present;
    if (rest > 0 && leaveType) {
      if (input.unpaidLeaveTypes.has(leaveType)) counts.unpaidLeaveDays += rest;
      else counts.paidLeaveDays += rest;
    }
  }

  counts.computedLopDays = Math.max(0, counts.workingDays - counts.presentDays - counts.paidLeaveDays);
  return counts;
};
