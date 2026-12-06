import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Leave from '../models/Leave';
import Employee from '../models/Employee';
import { logger } from '../utils/logger';
import {
  inScope,
  loadViewer,
  notifyUsers,
  reviewFilter,
  reviewerUserIdsFor,
  scopeFor,
  userIdForEmployee
} from '../services/hierarchyService';

const MY_LEAVES_LIMIT = 50;
const PENDING_LEAVES_PAGE_SIZE = 50;
const OBJECT_ID = /^[a-f\d]{24}$/i;

// Approved leave days used this calendar year against each type's annual allowance.
const leaveBalanceFor = async (employeeId: string | mongoose.Types.ObjectId, year: number) => {
  const leaves = await Leave.find({
    employee: employeeId,
    status: 'approved',
    startDate: { $gte: new Date(`${year}-01-01`) },
    endDate: { $lte: new Date(`${year}-12-31`) }
  });

  const balance = {
    sick: { used: 0, total: 12 },
    vacation: { used: 0, total: 21 },
    personal: { used: 0, total: 5 },
    maternity: { used: 0, total: 90 },
    paternity: { used: 0, total: 15 },
    emergency: { used: 0, total: 3 }
  };

  leaves.forEach(leave => {
    if (balance[leave.leaveType as keyof typeof balance]) {
      balance[leave.leaveType as keyof typeof balance].used += leave.totalDays;
    }
  });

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
    // Only fields an applicant may set: status, approver and totals are decided server-side,
    // so a request cannot arrive already approved.
    const { employee, leaveType, reason, documents } = req.body;
    const startDate = new Date(req.body.startDate);
    const endDate = new Date(req.body.endDate);
    if (isNaN(startDate.getTime()) || isNaN(endDate.getTime()) || endDate < startDate) {
      return res.status(400).json({ success: false, message: 'Valid startDate and endDate (end on or after start) are required' });
    }
    const totalDays = Math.ceil((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;

    const leave = new Leave({
      employee,
      leaveType,
      startDate,
      endDate,
      reason,
      documents: Array.isArray(documents) ? documents.filter((d: unknown) => typeof d === 'string') : undefined,
      totalDays,
      appliedDate: new Date()
    });
    
    await leave.save();
    await leave.populate('employee', 'firstName lastName employeeId');
    
    const { io } = await import('../server');
    io.emit('leave:created', leave);
    const reviewers = await reviewerUserIdsFor(String((leave.employee as any)?._id ?? leave.employee));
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

    const { io } = await import('../server');
    io.emit('leave:updated', leave);

    const employeeUserId = await userIdForEmployee((leave.employee as any)?._id ?? leave.employee);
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
    
    const { io } = await import('../server');
    io.emit('leave:cancelled', updatedLeave);
    res.json(updatedLeave);
  } catch (error) {
    res.status(400).json({ message: 'Error cancelling leave', error });
  }
};

export const getLeaveBalance = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.params;
    const balance = await leaveBalanceFor(employeeId, new Date().getFullYear());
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