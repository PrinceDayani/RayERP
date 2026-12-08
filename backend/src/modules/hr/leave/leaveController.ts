import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Leave, { HALF_DAYS, HalfDay, LEAVE_TYPES, LeaveType } from './Leave';
import LeavePolicy from '../../organization/leavePolicy/LeavePolicy';
import Holiday from '../../organization/holidays/Holiday';
import { calendarDays, dayKey, isWeeklyOff, resolveRulesForEmployee } from '../../organization/workSchedule/scheduleService';
import Employee from '../employees/Employee';
import { refuseIfPayrollLocked } from '../attendance/attendanceController';
import { logger } from '../../../utils/logger';
import { hasPermission } from '../../../utils/effectivePermissions';
import { parseZonedDay } from '../../../utils/timezoneHelper';
import { ADMIN_ROOM } from '../../../socket/auth.socket';
import {
  inScope,
  isApprover,
  loadViewer,
  notifyUsers,
  reviewFilter,
  reviewerUserIdsFor,
  scopeFor,
  userIdForEmployee
} from '../../../services/hierarchyService';

// Leave events go to administrators, the employee concerned and the reviewers involved,
// never to every connected client.
const emitLeaveEvent = async (event: string, payload: unknown, userIds: Array<string | undefined>) => {
  const { io } = await import('../../../server');
  const userRooms = new Set(userIds.filter((id): id is string => !!id).map(id => `user-${id}`));
  io.to([ADMIN_ROOM, ...userRooms]).emit(event, payload);
};

// Without ?page the first 50 are returned, as before pagination.
const MY_LEAVES_PAGE_SIZE = 50;
const MY_LEAVES_MAX_PAGE_SIZE = 100;
const PENDING_LEAVES_PAGE_SIZE = 50;
const OBJECT_ID = /^[a-f\d]{24}$/i;

const positiveInt = (raw: unknown, fallback: number) => Math.max(1, Number.parseInt(String(raw ?? ''), 10) || fallback);

// Leave dates arrive as YYYY-MM-DD and are stored as UTC midnight of that day,
// so the calendar day is the first ten characters of either form.
const leaveDayKey = (value: unknown): string | null => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    const key = value.slice(0, 10);
    const d = new Date(`${key}T00:00:00Z`);
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === key ? key : null;
  }
  const d = value instanceof Date ? value : new Date(String(value));
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const nextDayKey = (key: string): string => {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// Refuses (409 PAYROLL_LOCKED) a change to leave touching a month whose payroll is approved. The
// payroll lock reads days in APP_TIMEZONE, so each leave day becomes that zone's midnight first.
const refuseIfLeaveLocked = (res: Response, employee: mongoose.Types.ObjectId | string, start: unknown, end: unknown) =>
  refuseIfPayrollLocked(res, employee, parseZonedDay(leaveDayKey(start))!, parseZonedDay(leaveDayKey(end))!);

type ParsedHalfDay = { ok: true; value?: HalfDay } | { ok: false };

const parseHalfDay = (raw: unknown): ParsedHalfDay => {
  if (raw === undefined || raw === null || raw === '') return { ok: true };
  return HALF_DAYS.includes(raw as HalfDay) ? { ok: true, value: raw as HalfDay } : { ok: false };
};

interface LeaveDayCount {
  /** What the leave is charged against the balance. */
  totalDays: number;
  calendarDays: number;
  workingDays: number;
  weeklyOffs: number;
  holidays: { date: string; name: string }[];
  excludesNonWorkingDays: boolean;
}

// The one count used both to preview and to apply: weekly offs (from the employee's timings) and
// public holidays are not charged when the leave policy says so. A half day is charged 0.5, or
// nothing when it falls on a day off.
const countLeaveDays = async (
  employeeId: unknown,
  fromKey: string,
  toKey: string,
  halfDay?: HalfDay
): Promise<LeaveDayCount> => {
  const [policy, rules, holidays] = await Promise.all([
    LeavePolicy.getPolicy(),
    resolveRulesForEmployee(employeeId),
    Holiday.find({ date: { $gte: fromKey, $lte: toKey }, type: 'public' }).select('date name').sort({ date: 1 }).lean()
  ]);
  const holidayKeys = new Set(holidays.map(h => h.date));
  let weeklyOffs = 0;
  for (let key = fromKey; key <= toKey; key = nextDayKey(key)) {
    if (!holidayKeys.has(key) && isWeeklyOff(rules, key)) weeklyOffs++;
  }
  const calendar = calendarDays(fromKey, toKey);
  const workingDays = calendar - weeklyOffs - holidayKeys.size;
  const charged = policy.excludeNonWorkingDays ? workingDays : calendar;
  return {
    totalDays: halfDay ? Math.min(charged, 0.5) : charged,
    calendarDays: calendar,
    workingDays,
    weeklyOffs,
    holidays: holidays.map(h => ({ date: h.date, name: h.name })),
    excludesNonWorkingDays: policy.excludeNonWorkingDays
  };
};

type LeaveBalance = { used: number; pending: number; total: number; carriedForward: number };

// This year's approved and pending days per leave type against the policy quota, plus last
// year's unused quota where the type carries forward. Only leaves inside one calendar year count.
const balanceFor = async (employeeId: unknown): Promise<Partial<Record<LeaveType, LeaveBalance>>> => {
  const year = Number(dayKey(new Date()).slice(0, 4));
  const [policy, leaves] = await Promise.all([
    LeavePolicy.getPolicy(),
    Leave.find({
      employee: employeeId,
      status: { $in: ['approved', 'pending'] },
      startDate: { $gte: new Date(`${year - 1}-01-01`) },
      endDate: { $lte: new Date(`${year}-12-31`) }
    }).select('leaveType totalDays status startDate endDate').lean()
  ]);

  const used: Partial<Record<LeaveType, number>> = {};
  const usedLastYear: Partial<Record<LeaveType, number>> = {};
  const pending: Partial<Record<LeaveType, number>> = {};
  for (const l of leaves) {
    const startYear = l.startDate.getUTCFullYear();
    if (startYear !== l.endDate.getUTCFullYear()) continue;
    const bucket = l.status === 'pending' ? (startYear === year ? pending : null) : startYear === year ? used : usedLastYear;
    if (bucket) bucket[l.leaveType] = (bucket[l.leaveType] || 0) + l.totalDays;
  }

  const balance: Partial<Record<LeaveType, LeaveBalance>> = {};
  for (const t of policy.types) {
    const carriedForward = t.carryForward
      ? Math.min(t.maxCarryForward, Math.max(0, t.annualQuota - (usedLastYear[t.type] || 0)))
      : 0;
    balance[t.type] = {
      used: used[t.type] || 0,
      pending: pending[t.type] || 0,
      total: t.annualQuota + carriedForward,
      carriedForward
    };
  }
  return balance;
};

export const getAllLeaves = async (req: Request, res: Response) => {
  try {
    const { status, employee, startDate, endDate } = req.query;
    const filter: any = {};
    
    if (status) filter.status = status;
    if (employee) filter.employee = employee;
    
    // Check if someone is on leave on a specific date (for today's leave check)
    if (startDate && endDate && startDate === endDate) {
      const checkDate = new Date(startDate as string);
      filter.startDate = { $lte: checkDate };
      filter.endDate = { $gte: checkDate };
    } else if (startDate && endDate) {
      filter.startDate = { $gte: new Date(startDate as string) };
      filter.endDate = { $lte: new Date(endDate as string) };
    }
    
    const leaves = await Leave.find(filter)
      .populate('employee', 'firstName lastName employeeId')
      .populate('approvedBy', 'firstName lastName')
      .sort({ appliedDate: -1 });
    res.json({ success: true, data: leaves });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching leaves' });
  }
};

export const createLeave = async (req: Request, res: Response) => {
  try {
    const { employee, leaveType, startDate, endDate, reason, documents, halfDay } = req.body;
    if (!employee || !mongoose.Types.ObjectId.isValid(employee)) {
      return res.status(400).json({ success: false, message: 'Valid employee is required' });
    }
    if (!LEAVE_TYPES.includes(leaveType)) {
      return res.status(400).json({ success: false, message: 'Invalid leave type' });
    }
    const fromKey = leaveDayKey(startDate);
    const toKey = leaveDayKey(endDate);
    if (!fromKey || !toKey || toKey < fromKey) {
      return res.status(400).json({ success: false, message: 'Valid start and end dates are required, with the end on or after the start' });
    }
    const half = parseHalfDay(halfDay);
    if (half.ok === false) {
      return res.status(400).json({ success: false, message: "halfDay must be 'first' or 'second'" });
    }
    if (half.value && fromKey !== toKey) {
      return res.status(400).json({ success: false, message: 'A half-day leave covers a single day' });
    }

    const { totalDays } = await countLeaveDays(employee, fromKey, toKey, half.value);
    if (totalDays === 0) {
      return res.status(400).json({ success: false, message: 'The selected dates fall entirely on weekly offs or holidays' });
    }
    if (await refuseIfLeaveLocked(res, employee, fromKey, toKey)) return;

    // Only the applicant's fields are taken from the body; status and approval
    // fields are set by the approval flow, never by the applicant.
    const leave = new Leave({
      employee,
      leaveType,
      startDate: new Date(fromKey),
      endDate: new Date(toKey),
      reason,
      documents: Array.isArray(documents) ? documents.filter((d: unknown) => typeof d === 'string') : undefined,
      totalDays,
      halfDay: half.value,
      appliedDate: new Date()
    });
    
    await leave.save();
    await leave.populate('employee', 'firstName lastName employeeId');
    
    const reviewers = await reviewerUserIdsFor(String((leave.employee as any)?._id ?? leave.employee));
    await emitLeaveEvent('leave:created', leave, [
      await userIdForEmployee((leave.employee as any)?._id ?? leave.employee),
      ...reviewers
    ]);
    const who = leave.employee as any;
    await notifyUsers(reviewers, {
      type: 'info',
      title: 'Leave request to review',
      message: `${[who?.firstName, who?.lastName].filter(Boolean).join(' ') || 'An employee'} requested ` +
        `${leave.halfDay ? `half a day (${leave.halfDay} half)` : `${leave.totalDays} day(s)`} of ${leave.leaveType} leave ` +
        `from ${leave.startDate.toISOString().slice(0, 10)}.`,
      // review: for the reviewer's queue rather than about their own leave.
      metadata: { kind: 'leave', id: String(leave._id), review: true }
    });

    res.status(201).json({ success: true, data: leave });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Error creating leave request' });
  }
};

export const getPendingLeaves = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    // Reviewers see their team's pending requests, never their own.
    const filter = { status: 'pending', ...reviewFilter(await scopeFor(await loadViewer(String(req.user._id)))) };
    const [leaves, total] = await Promise.all([
      Leave.find(filter)
        .populate('employee', 'firstName lastName employeeId')
        .sort({ startDate: 1 })
        .skip((page - 1) * PENDING_LEAVES_PAGE_SIZE)
        .limit(PENDING_LEAVES_PAGE_SIZE)
        .lean(),
      Leave.countDocuments(filter)
    ]);
    res.json({ success: true, data: leaves, pagination: { page, limit: PENDING_LEAVES_PAGE_SIZE, total } });
  } catch (error) {
    logger.error('Error fetching pending leaves', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching pending leaves' });
  }
};

export const updateLeaveStatus = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, rejectionReason } = req.body;
    if (!['approved', 'rejected', 'cancelled'].includes(status)) {
      return res.status(400).json({ success: false, message: "status must be 'approved', 'rejected' or 'cancelled'" });
    }

    // Reviewers act on their team only, never on their own leave; the reviewer is always the caller.
    const scope = await scopeFor(await loadViewer(String(req.user._id)));
    const leave = OBJECT_ID.test(id) ? await Leave.findById(id) : null;
    if (!leave || !inScope(scope, leave.employee)) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
    }
    if (scope.selfEmployeeId && String(leave.employee) === scope.selfEmployeeId) {
      return res.status(403).json({ success: false, message: 'You cannot decide your own leave request' });
    }
    if (status !== 'cancelled' && leave.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Leave request already processed' });
    }
    if (await refuseIfLeaveLocked(res, leave.employee, leave.startDate, leave.endDate)) return;

    const reviewer = scope.selfEmployeeId;
    leave.status = status;
    if (status === 'approved') {
      leave.set('approvedBy', reviewer);
      leave.approvedDate = new Date();
    } else if (status === 'rejected') {
      leave.set('approvedBy', reviewer);
      leave.rejectionReason = typeof rejectionReason === 'string' ? rejectionReason.trim().slice(0, 500) : undefined;
    } else {
      leave.set('cancelledBy', reviewer);
      leave.cancelledDate = new Date();
    }
    await leave.save();
    await leave.populate('employee', 'firstName lastName employeeId');
    await leave.populate('approvedBy', 'firstName lastName');

    const employeeUserId = await userIdForEmployee((leave.employee as any)?._id ?? leave.employee);
    await emitLeaveEvent('leave:updated', leave, [employeeUserId, String(req.user._id)]);

    if (employeeUserId) {
      const range = `${leave.startDate.toISOString().slice(0, 10)} to ${leave.endDate.toISOString().slice(0, 10)}`;
      await notifyUsers([employeeUserId], {
        type: status === 'approved' ? 'success' : 'warning',
        title: `Leave ${status}`,
        message: `Your ${leave.leaveType} leave (${range}) was ${status}` +
          (status === 'rejected' && leave.rejectionReason ? `: ${leave.rejectionReason}` : '.'),
        metadata: { kind: 'leave', id: String(leave._id) }
      });
    }
    res.json({ success: true, data: leave });
  } catch (error) {
    res.status(400).json({ success: false, message: 'Error updating leave status' });
  }
};

// Employees cancel their own leave while it is pending, or approved and not yet started. Reviewers
// cancel pending or approved leave of people in their scope. The canceller is always the caller.
export const cancelLeave = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const rawReason = req.body?.cancellationReason;
    const cancellationReason = typeof rawReason === 'string' ? rawReason.trim().slice(0, 500) || undefined : undefined;

    const viewer = await loadViewer(String(req.user._id));
    const leave = OBJECT_ID.test(id) ? await Leave.findById(id) : null;
    if (!leave) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
    }
    const own = viewer.employee !== undefined && String(leave.employee) === String(viewer.employee._id);
    if (own) {
      const started = leave.startDate.toISOString().slice(0, 10) <= dayKey(new Date());
      if (leave.status === 'approved' && started) {
        return res.status(400).json({ success: false, message: 'Leave that has started can only be cancelled by your reviewer' });
      }
    } else if (!(await isApprover(viewer)) || !inScope(await scopeFor(viewer), leave.employee)) {
      return res.status(404).json({ success: false, message: 'Leave request not found' });
    }
    if (leave.status !== 'pending' && leave.status !== 'approved') {
      return res.status(400).json({ success: false, message: 'Only pending or approved leave can be cancelled' });
    }
    if (await refuseIfLeaveLocked(res, leave.employee, leave.startDate, leave.endDate)) return;

    const wasApproved = leave.status === 'approved';
    leave.status = 'cancelled';
    leave.set('cancelledBy', viewer.employee?._id);
    leave.cancelledDate = new Date();
    leave.cancellationReason = cancellationReason;
    await leave.save();
    await leave.populate('employee', 'firstName lastName employeeId');
    await leave.populate('approvedBy', 'firstName lastName');
    await leave.populate('cancelledBy', 'firstName lastName');

    const employeeId = String((leave.employee as any)?._id ?? leave.employee);
    const [employeeUserId, reviewers] = await Promise.all([userIdForEmployee(employeeId), reviewerUserIdsFor(employeeId)]);
    await emitLeaveEvent('leave:cancelled', leave, [employeeUserId, String(req.user._id), ...reviewers]);

    const range = `${leave.startDate.toISOString().slice(0, 10)} to ${leave.endDate.toISOString().slice(0, 10)}`;
    if (own) {
      const who = leave.employee as any;
      await notifyUsers(reviewers.filter(userId => userId !== viewer.userId), {
        type: 'info',
        title: 'Leave cancelled',
        message: `${[who?.firstName, who?.lastName].filter(Boolean).join(' ') || 'An employee'} cancelled their ` +
          `${wasApproved ? 'approved' : 'pending'} ${leave.leaveType} leave (${range}).`,
        metadata: { kind: 'leave', id: String(leave._id), review: true }
      });
    } else if (employeeUserId) {
      await notifyUsers([employeeUserId], {
        type: 'warning',
        title: 'Leave cancelled',
        message: `Your ${leave.leaveType} leave (${range}) was cancelled` + (cancellationReason ? `: ${cancellationReason}` : '.'),
        metadata: { kind: 'leave', id: String(leave._id) }
      });
    }
    res.json({ success: true, data: leave });
  } catch (error) {
    logger.error('Error cancelling leave', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error cancelling leave' });
  }
};

// Own balance, anyone in the caller's reporting scope (team leaders, management, Root / level 80+),
// or HR staff: holders of both leaves.view and employees.view, who already read every employee's
// HR record and the leave register.
export const getLeaveBalance = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    if (!OBJECT_ID.test(employeeId)) {
      return res.status(400).json({ success: false, message: 'Invalid employee id' });
    }
    const allowed =
      inScope(await scopeFor(await loadViewer(String(req.user._id))), employeeId) ||
      ((await hasPermission(req.user, 'leaves.view')) && (await hasPermission(req.user, 'employees.view')));
    if (!allowed) {
      return res.status(403).json({ success: false, message: "You can only view your own or your team's leave balance" });
    }
    res.json({ success: true, data: await balanceFor(employeeId) });
  } catch (error) {
    logger.error('Error fetching leave balance', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching leave balance' });
  }
};

export const getMyLeaveBalance = async (req: Request, res: Response) => {
  try {
    const employee = await Employee.findOne({ user: req.user._id }).select('_id').lean();
    if (!employee) {
      return res.status(403).json({ success: false, message: 'Employee record not found' });
    }
    res.json({ success: true, data: await balanceFor(employee._id) });
  } catch (error) {
    logger.error('Error fetching own leave balance', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching leave balance' });
  }
};

// Days a leave from ?start to ?end (YYYY-MM-DD, optional ?halfDay=first|second for one day) would be
// charged, by the same count applying uses; with ?type, that type's balance too.
export const previewMyLeave = async (req: Request, res: Response) => {
  try {
    const employee = await Employee.findOne({ user: req.user._id }).select('_id').lean();
    if (!employee) {
      return res.status(403).json({ success: false, message: 'Employee record not found' });
    }
    const fromKey = leaveDayKey(req.query.start);
    const toKey = leaveDayKey(req.query.end);
    if (!fromKey || !toKey || toKey < fromKey) {
      return res.status(400).json({ success: false, message: 'start and end (YYYY-MM-DD) are required, with the end on or after the start' });
    }
    const type = req.query.type;
    if (type !== undefined && !LEAVE_TYPES.includes(type as LeaveType)) {
      return res.status(400).json({ success: false, message: 'Invalid leave type' });
    }
    const half = parseHalfDay(req.query.halfDay);
    if (half.ok === false) {
      return res.status(400).json({ success: false, message: "halfDay must be 'first' or 'second'" });
    }
    if (half.value && fromKey !== toKey) {
      return res.status(400).json({ success: false, message: 'A half-day leave covers a single day' });
    }

    const [count, balance] = await Promise.all([
      countLeaveDays(employee._id, fromKey, toKey, half.value),
      type ? balanceFor(employee._id) : Promise.resolve(undefined)
    ]);
    res.json({ success: true, data: { ...count, balance: balance?.[type as LeaveType] ?? null } });
  } catch (error) {
    logger.error('Error previewing leave', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error previewing leave' });
  }
};

// Own leaves, newest first: ?page (default 1) and ?limit (default 50, at most 100).
export const getMyLeaves = async (req: Request, res: Response) => {
  try {
    const employee = await Employee.findOne({ user: req.user._id }).select('_id firstName lastName employeeId').lean();
    if (!employee) {
      return res.status(403).json({ success: false, message: 'Employee record not found' });
    }

    const page = positiveInt(req.query.page, 1);
    const limit = Math.min(MY_LEAVES_MAX_PAGE_SIZE, positiveInt(req.query.limit, MY_LEAVES_PAGE_SIZE));
    const filter = { employee: employee._id };
    const [leaves, total] = await Promise.all([
      Leave.find(filter).sort({ startDate: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
      Leave.countDocuments(filter)
    ]);

    res.json({ success: true, data: { employee, leaves }, pagination: { page, limit, total } });
  } catch (error) {
    logger.error('Error fetching own leaves', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching leaves' });
  }
};
