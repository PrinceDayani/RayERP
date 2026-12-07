import { Request, Response } from 'express';
import ApprovalRequest from '../models/ApprovalRequest';
import ApprovalConfig from '../models/ApprovalConfig';
import { logger } from '../utils/logger';
import mongoose from 'mongoose';
import { handleApprovalCompletion } from '../integrations/approvalCompletionHandler';
import { getEffectivePermissions, hasPermission, isAdmin, isRoot } from '../utils/effectivePermissions';
import { isSelfApproval } from '../middleware/financePermission.middleware';
import { sendApprovalRequestEmail } from '../utils/approvalEmailService';

// The permission that lets a user decide an approval request of each entity type.
const APPROVAL_PERMISSIONS: Record<string, string> = {
  JOURNAL: 'journal.approve',
  VOUCHER: 'journal.approve',
  PAYMENT: 'payments.approve',
  INVOICE: 'invoices.approve',
  EXPENSE: 'expenses.approve'
};

const parseLimit = (value: unknown, fallback = 50) => Math.min(Math.max(parseInt(String(value), 10) || fallback, 1), 100);
const parsePage = (value: unknown) => Math.max(parseInt(String(value), 10) || 1, 1);

/** Returns an error message when the user may not approve or reject the current level, else null. */
const checkApprovalAuthority = async (user: any, approval: any, level: any): Promise<string | null> => {
  const permission = APPROVAL_PERMISSIONS[approval.entityType];
  if (!permission || !(await hasPermission(user, permission))) {
    return `Insufficient permissions: ${permission || 'approval permission'} required`;
  }
  if (isSelfApproval(user, approval.requestedBy)) {
    return 'You cannot decide an approval request you raised';
  }
  const approverIds: any[] = level?.approverIds || [];
  if (approverIds.length > 0 && !(await isAdmin(user)) && !approverIds.some(id => String(id) === String(user._id))) {
    return 'You are not an approver for this level';
  }
  return null;
};

const determineApprovalLevels = async (amount: number, entityType: string) => {
  const config = await ApprovalConfig.findOne({ entityType, isActive: true });
  if (!config) throw new Error('Approval configuration not found');
  return config.levels
    .filter(level => amount >= level.amountThreshold || level.level === 1)
    .map(level => ({
      level: level.level,
      approverRole: level.approverRole,
      approverIds: [],
      amountThreshold: level.amountThreshold,
      status: 'PENDING'
    }));
};

// Create approval request
export const createApprovalRequest = async (req: Request, res: Response) => {
  try {
    const { entityType, entityId, title, description, amount, metadata } = req.body;
    
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const levels = await determineApprovalLevels(amount, entityType);

    const priority = amount > 200000 ? 'HIGH' : amount > 50000 ? 'MEDIUM' : 'LOW';

    const approval = new ApprovalRequest({
      entityType,
      entityId,
      title,
      description,
      amount,
      requestedBy: req.user.id,
      approvalLevels: levels,
      totalLevels: levels.length,
      priority,
      metadata
    });

    await approval.save();

    // TODO: Send notification to approvers
    
    res.status(201).json({ success: true, data: approval });
  } catch (error: any) {
    logger.error('Create approval error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
};

// Get pending approvals for current user
export const getPendingApprovals = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // Requests the user is allowed to decide: entity types they hold the approve permission for,
    // excluding their own requests (separation of duties).
    const permissions = await getEffectivePermissions(req.user);
    const entityTypes = Object.keys(APPROVAL_PERMISSIONS)
      .filter(type => permissions.has('*') || permissions.has(APPROVAL_PERMISSIONS[type]));
    if (entityTypes.length === 0) {
      return res.json({ success: true, data: [] });
    }

    const filter: any = {
      status: 'PENDING',
      'approvalLevels.status': 'PENDING',
      entityType: { $in: entityTypes }
    };
    if (!isRoot(req.user)) filter.requestedBy = { $ne: req.user._id };

    const approvals = await ApprovalRequest.find(filter)
      .populate('requestedBy', 'name email')
      .sort({ priority: -1, requestedAt: -1 })
      .limit(parseLimit(req.query.limit));

    res.json({ success: true, data: approvals });
  } catch (error: any) {
    logger.error('Get pending approvals error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get all approvals with filters
export const getAllApprovals = async (req: Request, res: Response) => {
  try {
    const { status, entityType, priority, startDate, endDate } = req.query;
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit, 20);

    const filter: any = {};
    if (status) filter.status = String(status);
    if (entityType) filter.entityType = String(entityType);
    if (priority) filter.priority = String(priority);
    if (startDate || endDate) {
      filter.requestedAt = {};
      if (startDate) filter.requestedAt.$gte = new Date(startDate as string);
      if (endDate) filter.requestedAt.$lte = new Date(endDate as string);
    }

    const skip = (page - 1) * limit;

    const [approvals, total] = await Promise.all([
      ApprovalRequest.find(filter)
        .populate('requestedBy', 'name email')
        .populate('approvalLevels.approvedBy', 'name email')
        .sort({ requestedAt: -1 })
        .skip(skip)
        .limit(limit),
      ApprovalRequest.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: approvals,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error: any) {
    logger.error('Get all approvals error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get approval by ID
export const getApprovalById = async (req: Request, res: Response) => {
  try {
    const approval = await ApprovalRequest.findById(req.params.id)
      .populate('requestedBy', 'name email')
      .populate('approvalLevels.approvedBy', 'name email');

    if (!approval) {
      return res.status(404).json({ success: false, message: 'Approval not found' });
    }

    res.json({ success: true, data: approval });
  } catch (error: any) {
    logger.error('Get approval error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Approve request
export const approveRequest = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    if (!req.user) {
      await session.abortTransaction();
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { comments } = req.body;
    const approval = await ApprovalRequest.findById(req.params.id).session(session);

    if (!approval) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Approval not found' });
    }

    if (approval.status !== 'PENDING') {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Approval already processed' });
    }

    const currentLevel = approval.approvalLevels.find(l => l.level === approval.currentLevel);
    if (!currentLevel) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Current level not found' });
    }

    if (currentLevel.status !== 'PENDING') {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Level already processed' });
    }

    const denied = await checkApprovalAuthority(req.user, approval, currentLevel);
    if (denied) {
      await session.abortTransaction();
      return res.status(403).json({ success: false, message: denied });
    }

    // Update current level
    currentLevel.status = 'APPROVED';
    currentLevel.approvedBy = req.user._id;
    currentLevel.approvedAt = new Date();
    currentLevel.comments = comments;

    // Check if all levels approved
    const allApproved = approval.approvalLevels.every(l => l.status === 'APPROVED');
    
    if (allApproved) {
      approval.status = 'APPROVED';
      approval.completedAt = new Date();
    } else {
      approval.currentLevel += 1;
    }

    await approval.save({ session });
    await session.commitTransaction();

    // Handle completion if all approved
    if (allApproved) {
      await handleApprovalCompletion(approval._id, 'APPROVED', req.user._id);
    }

    res.json({ success: true, data: approval, message: 'Approved successfully' });
  } catch (error: any) {
    await session.abortTransaction();
    logger.error('Approve request error:', error);
    res.status(500).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

// Reject request
export const rejectRequest = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    if (!req.user) {
      await session.abortTransaction();
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { reason } = req.body;
    if (!reason) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Rejection reason required' });
    }

    const approval = await ApprovalRequest.findById(req.params.id).session(session);

    if (!approval) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Approval not found' });
    }

    if (approval.status !== 'PENDING') {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Approval already processed' });
    }

    const currentLevel = approval.approvalLevels.find(l => l.level === approval.currentLevel);
    const denied = await checkApprovalAuthority(req.user, approval, currentLevel);
    if (denied) {
      await session.abortTransaction();
      return res.status(403).json({ success: false, message: denied });
    }

    if (currentLevel) {
      currentLevel.status = 'REJECTED';
      currentLevel.approvedBy = req.user._id;
      currentLevel.approvedAt = new Date();
      currentLevel.comments = reason;
    }

    approval.status = 'REJECTED';
    approval.completedAt = new Date();

    await approval.save({ session });
    await session.commitTransaction();

    // Handle rejection
    await handleApprovalCompletion(approval._id, 'REJECTED', req.user._id, reason);

    res.json({ success: true, data: approval, message: 'Rejected successfully' });
  } catch (error: any) {
    await session.abortTransaction();
    logger.error('Reject request error:', error);
    res.status(500).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

// Get approval statistics
export const getApprovalStats = async (req: Request, res: Response) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const [pending, underReview, approvedToday, totalAmount, recentApprovals] = await Promise.all([
      ApprovalRequest.countDocuments({ status: 'PENDING', currentLevel: 1 }),
      ApprovalRequest.countDocuments({ status: 'PENDING', currentLevel: { $gt: 1 } }),
      ApprovalRequest.countDocuments({ status: 'APPROVED', completedAt: { $gte: today } }),
      ApprovalRequest.aggregate([
        { $match: { status: 'PENDING' } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
      ApprovalRequest.find({ status: 'PENDING' })
        .sort({ priority: -1, requestedAt: -1 })
        .limit(5)
        .populate('requestedBy', 'name email')
    ]);

    res.json({
      success: true,
      data: {
        pending,
        underReview,
        approvedToday,
        totalAmount: totalAmount[0]?.total || 0,
        recentApprovals
      }
    });
  } catch (error: any) {
    logger.error('Get approval stats error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get approval history
export const getApprovalHistory = async (req: Request, res: Response) => {
  try {
    const page = parsePage(req.query.page);
    const limit = parseLimit(req.query.limit, 20);
    const skip = (page - 1) * limit;

    const [approvals, total] = await Promise.all([
      ApprovalRequest.find({ status: { $in: ['APPROVED', 'REJECTED'] } })
        .populate('requestedBy', 'name email')
        .populate('approvalLevels.approvedBy', 'name email')
        .sort({ completedAt: -1 })
        .skip(skip)
        .limit(limit),
      ApprovalRequest.countDocuments({ status: { $in: ['APPROVED', 'REJECTED'] } })
    ]);

    res.json({
      success: true,
      data: approvals,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error: any) {
    logger.error('Get approval history error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Send reminder
export const sendReminder = async (req: Request, res: Response) => {
  try {
    const approval = await ApprovalRequest.findById(req.params.id)
      .populate('approvalLevels.approverIds', 'name email');
    
    if (!approval) {
      return res.status(404).json({ success: false, message: 'Approval not found' });
    }

    const currentLevel = approval.approvalLevels.find(l => l.level === approval.currentLevel);
    if (!currentLevel) {
      return res.status(404).json({ success: false, message: 'Current level not found' });
    }
    if (approval.status !== 'PENDING') {
      return res.status(400).json({ success: false, message: 'Approval already processed' });
    }
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      return res.status(501).json({ success: false, code: 'EMAIL_NOT_CONFIGURED', message: 'Email is not configured on this server' });
    }

    const approvers = (currentLevel.approverIds as any[]).filter(a => a?.email);
    if (approvers.length === 0) {
      return res.status(400).json({ success: false, message: 'This level has no named approvers to remind' });
    }
    for (const approver of approvers) {
      await sendApprovalRequestEmail(approver.email, approver.name, approval);
    }

    res.json({ success: true, message: `Reminder sent to ${approvers.length} approver(s)` });
  } catch (error: any) {
    logger.error('Send reminder error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Search by ID
export const searchById = async (req: Request, res: Response) => {
  try {
    const query = String(req.query.query || '').trim();
    if (!query) {
      return res.json({ success: true, data: [] });
    }
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const conditions: any[] = [{ title: { $regex: escaped, $options: 'i' } }];
    if (mongoose.Types.ObjectId.isValid(query)) conditions.push({ _id: query });

    const approvals = await ApprovalRequest.find({ $or: conditions })
      .populate('requestedBy', 'name email')
      .limit(10);

    res.json({ success: true, data: approvals });
  } catch (error: any) {
    logger.error('Search error:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export default {
  createApprovalRequest,
  getPendingApprovals,
  getAllApprovals,
  getApprovalById,
  approveRequest,
  rejectRequest,
  getApprovalStats,
  getApprovalHistory,
  sendReminder,
  searchById
};
