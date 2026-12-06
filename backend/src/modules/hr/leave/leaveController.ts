import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Leave, { LEAVE_TYPES, LeaveType } from './Leave';
import LeavePolicy from '../../organization/leavePolicy/LeavePolicy';
import { calendarDays, countWorkingDays, resolveRulesForEmployee } from '../../organization/workSchedule/scheduleService';
import Employee from '../employees/Employee';
import { logger } from '../../../utils/logger';
import { ADMIN_ROOM } from '../../../socket/auth.socket';
import {
  inScope,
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

const MY_LEAVES_LIMIT = 50;
const PENDING_LEAVES_PAGE_SIZE = 50;
const OBJECT_ID = /^[a-f\d]{24}$/i;

// Leave dates arrive as YYYY-MM-DD and are stored as UTC midnight of that day,
// so the calendar day is the first ten characters of either form.
const leaveDayKey = (value: unknown): string | null => {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) return value.slice(0, 10);
  const d = value instanceof Date ? value : new Date(String(value));
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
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
    const { employee, leaveType, startDate, endDate, reason, documents } = req.body;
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

    const policy = await LeavePolicy.getPolicy();
    const totalDays = policy.excludeNonWorkingDays
      ? await countWorkingDays(await resolveRulesForEmployee(employee), fromKey, toKey)
      : calendarDays(fromKey, toKey);
    if (totalDays === 0) {
      return res.status(400).json({ success: false, message: 'The selected dates fall entirely on weekly offs or holidays' });
    }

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
        `${leave.totalDays} day(s) of ${leave.leaveType} leave from ${leave.startDate.toISOString().slice(0, 10)}.`,
      metadata: { kind: 'leave', id: String(leave._id) }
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

export const cancelLeave = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { cancellationReason } = req.body;

    // Same reviewer rules as status changes; the canceller is always the caller.
    const scope = await scopeFor(await loadViewer(String(req.user._id)));
    const leave = OBJECT_ID.test(id) ? await Leave.findById(id) : null;
    if (!leave || !inScope(scope, leave.employee)) {
      return res.status(404).json({ message: 'Leave request not found' });
    }
    const cancelledBy = scope.selfEmployeeId;
    
    // Only allow cancellation of pending or approved leaves
    if (leave.status === 'cancelled' || leave.status === 'rejected') {
      return res.status(400).json({ message: 'Cannot cancel this leave request' });
    }
    
    const updatedLeave = await Leave.findByIdAndUpdate(id, {
      status: 'cancelled',
      cancelledBy,
      cancelledDate: new Date(),
      cancellationReason
    }, { new: true })
      .populate('employee', 'firstName lastName employeeId')
      .populate('approvedBy', 'firstName lastName')
      .populate('cancelledBy', 'firstName lastName');
    
    await emitLeaveEvent('leave:cancelled', updatedLeave, [
      await userIdForEmployee((updatedLeave?.employee as any)?._id ?? updatedLeave?.employee),
      String(req.user._id)
    ]);
    res.json(updatedLeave);
  } catch (error) {
    res.status(400).json({ message: 'Error cancelling leave', error });
  }
};

export const getLeaveBalance = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(employeeId)) {
      return res.status(400).json({ success: false, message: 'Invalid employee id' });
    }
    const currentYear = new Date().getFullYear();
    const usedIn = async (year: number) => {
      const leaves = await Leave.find({
        employee: employeeId,
        status: 'approved',
        startDate: { $gte: new Date(`${year}-01-01`) },
        endDate: { $lte: new Date(`${year}-12-31`) }
      }).select('leaveType totalDays').lean();
      const used: Partial<Record<LeaveType, number>> = {};
      for (const l of leaves) used[l.leaveType] = (used[l.leaveType] || 0) + l.totalDays;
      return used;
    };

    const policy = await LeavePolicy.getPolicy();
    const [usedNow, usedLastYear] = await Promise.all([usedIn(currentYear), usedIn(currentYear - 1)]);

    // Carry-forward is the previous year's unused quota, capped per type.
    const balance: Partial<Record<LeaveType, { used: number; total: number; carriedForward: number }>> = {};
    for (const t of policy.types) {
      const carriedForward = t.carryForward
        ? Math.min(t.maxCarryForward, Math.max(0, t.annualQuota - (usedLastYear[t.type] || 0)))
        : 0;
      balance[t.type] = { used: usedNow[t.type] || 0, total: t.annualQuota + carriedForward, carriedForward };
    }

    res.json({ success: true, data: balance });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching leave balance' });
  }
};

export const getMyLeaves = async (req: Request, res: Response) => {
  try {
    const employee = await Employee.findOne({ user: req.user._id }).select('_id firstName lastName employeeId').lean();
    if (!employee) {
      return res.status(403).json({ success: false, message: 'Employee record not found' });
    }

    // Leave allowances are not shown to employees yet: HR will define them later.
    const leaves = await Leave.find({ employee: employee._id }).sort({ startDate: -1 }).limit(MY_LEAVES_LIMIT).lean();

    res.json({ success: true, data: { employee, leaves } });
  } catch (error) {
    logger.error('Error fetching own leaves', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching leaves' });
  }
};