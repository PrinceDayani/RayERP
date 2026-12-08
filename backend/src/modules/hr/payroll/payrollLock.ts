import { Types } from 'mongoose';
import { dayKey } from '../../organization/workSchedule/scheduleService';
import Payslip, { LOCKED_PAYSLIP_STATUSES } from './Payslip';
import { nextKey } from './payrollHelpers';

/**
 * True when payroll for the employee's month containing `date` is approved, posted or paid, so
 * attendance or leave for that day must no longer change. `date` is read as a calendar day in
 * APP_TIMEZONE (the form attendance days are stored in).
 */
export const isPayrollLocked = async (employeeId: Types.ObjectId | string, date: Date): Promise<boolean> => {
  const [year, month] = dayKey(date).split('-').map(Number);
  return !!(await Payslip.exists({ employee: employeeId, year, month, status: { $in: LOCKED_PAYSLIP_STATUSES } }));
};

/** True when any month touched by the date range (inclusive) is locked, e.g. for a leave. */
export const isPayrollLockedForRange = async (employeeId: Types.ObjectId | string, from: Date, to: Date): Promise<boolean> => {
  const months: { year: number; month: number }[] = [];
  const lastKey = dayKey(to);
  for (let key = dayKey(from); key <= lastKey; key = nextKey(key)) {
    const [year, month] = key.split('-').map(Number);
    if (!months.some(m => m.year === year && m.month === month)) months.push({ year, month });
    if (months.length > 24) break;
  }
  if (!months.length) return false;
  return !!(await Payslip.exists({ employee: employeeId, status: { $in: LOCKED_PAYSLIP_STATUSES }, $or: months }));
};
