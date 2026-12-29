import { randomBytes } from 'crypto';
import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import User from '../../models/User';
import UserSession from '../../models/UserSession';
import { Role } from '../../models/Role';
import Employee from '../hr/employees/Employee';
import emailService from '../../services/emailService';
import { notifyUsers } from '../../services/hierarchyService';
import { isRoot, roleLevel } from '../../utils/effectivePermissions';
import { logActivity } from '../../utils/activityLogger';
import { logger } from '../../utils/logger';

// People ask for their account to be deleted from the Ray Site app; someone with users.delete carries
// it out. The User record itself stays, because employment, attendance and project records refer to it:
// what is erased is everything used to sign in or reach the person's phone.

const LIST_LIMIT = 50;
const MAX_PASSWORD_LENGTH = 128;

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ success: false, code, message });

const notifyDeleters = async (userId: string, name: string): Promise<void> => {
  const roles = await Role.find({
    $or: [{ name: /^root$/i }, { permissions: { $in: ['*', 'users.delete'] } }]
  }).select('_id').lean();
  const deleters = await User.find({
    _id: { $ne: userId },
    role: { $in: roles.map(role => role._id) },
    status: { $in: ['active', null] }
  }).select('_id').lean();
  await notifyUsers(deleters.map(user => String(user._id)), {
    type: 'warning',
    priority: 'high',
    title: 'Account deletion requested',
    message: `${name} asked for their account to be deleted. Review it in User Management.`,
    actionUrl: '/dashboard/users',
    metadata: { kind: 'account_deletion', id: userId }
  });
};

// GET /api/auth/account-deletion/me
export const getMyDeletionRequest = async (req: Request, res: Response) => {
  try {
    const user = await User.findById(req.user!._id).select('+deletionRequest').lean();
    return res.status(200).json({ success: true, data: { requestedAt: user?.deletionRequest?.requestedAt ?? null } });
  } catch (error: any) {
    logger.error(`Loading the deletion request of user ${req.user!._id} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not load your deletion request.' });
  }
};

// POST /api/auth/account-deletion/me
export const requestMyDeletion = async (req: Request, res: Response) => {
  const password = req.body?.password;
  if (typeof password !== 'string' || !password || password.length > MAX_PASSWORD_LENGTH) {
    return fail(res, 400, 'PASSWORD_REQUIRED', 'Enter your password to confirm.');
  }
  if (isRoot(req.user)) {
    return fail(res, 403, 'ROOT_ACCOUNT', 'The Root account cannot be deleted.');
  }

  const userId = String(req.user!._id);
  try {
    const user = await User.findById(userId).select('name +password +deletionRequest');
    // 400, not 401: the session is valid, and clients sign the user out on a 401.
    if (!user?.password || !(await user.comparePassword(password))) {
      return fail(res, 400, 'WRONG_PASSWORD', 'Your password is incorrect.');
    }

    const requestedAt = new Date();
    const result = await User.updateOne(
      { _id: userId, deletionRequest: null },
      { $set: { deletionRequest: { requestedAt } } }
    );
    if (result.modifiedCount === 0) {
      // Already asked: the first request stands and nobody is notified again.
      const current = await User.findById(userId).select('+deletionRequest').lean();
      return res.status(200).json({ success: true, data: { requestedAt: current?.deletionRequest?.requestedAt ?? null } });
    }

    logger.info(`User ${userId} asked for their account to be deleted`);
    try {
      await notifyDeleters(userId, user.name);
    } catch (error: any) {
      // The request is saved and listed in User Management either way.
      logger.error(`Notifying about the deletion request of user ${userId} failed: ${error.message}`);
    }
    return res.status(201).json({ success: true, data: { requestedAt } });
  } catch (error: any) {
    logger.error(`Saving the deletion request of user ${userId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not send your request. Please try again.' });
  }
};

// DELETE /api/auth/account-deletion/me
export const cancelMyDeletion = async (req: Request, res: Response) => {
  const userId = String(req.user!._id);
  try {
    const result = await User.updateOne({ _id: userId }, { $unset: { deletionRequest: 1 } });
    if (result.modifiedCount > 0) logger.info(`User ${userId} withdrew their account deletion request`);
    return res.status(200).json({ success: true, data: { requestedAt: null } });
  } catch (error: any) {
    logger.error(`Withdrawing the deletion request of user ${userId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not cancel your request. Please try again.' });
  }
};

// GET /api/auth/account-deletion
export const listDeletionRequests = async (_req: Request, res: Response) => {
  try {
    const filter = { 'deletionRequest.requestedAt': { $exists: true } };
    const [users, total] = await Promise.all([
      User.find(filter)
        .select('name email +deletionRequest')
        .sort({ 'deletionRequest.requestedAt': 1 })
        .limit(LIST_LIMIT)
        .lean(),
      User.countDocuments(filter)
    ]);
    const employees = await Employee.find({ user: { $in: users.map(user => user._id) } })
      .select('user employeeId')
      .lean();
    const codeByUser = new Map(employees.map(employee => [String(employee.user), employee.employeeId]));
    return res.status(200).json({
      success: true,
      total,
      data: users.map(user => ({
        userId: String(user._id),
        name: user.name,
        email: user.email,
        employeeCode: codeByUser.get(String(user._id)) ?? null,
        requestedAt: user.deletionRequest!.requestedAt
      }))
    });
  } catch (error: any) {
    logger.error(`Listing account deletion requests failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not load account deletion requests.' });
  }
};

// POST /api/auth/account-deletion/:userId/complete
export const completeDeletion = async (req: Request, res: Response) => {
  const { userId } = req.params;
  if (!/^[a-f0-9]{24}$/i.test(userId)) {
    return fail(res, 400, 'INVALID_ID', 'Invalid user id.');
  }

  try {
    const target = await User.findById(userId).select('name email role +deletionRequest').populate('role').lean();
    if (!target?.deletionRequest) {
      return fail(res, 404, 'REQUEST_NOT_FOUND', 'This person has no open deletion request.');
    }
    // Same bar as deleting a user: never Root, and only accounts below the caller's own level.
    if (isRoot(target) || roleLevel(target) >= roleLevel(req.user)) {
      return fail(res, 403, 'FORBIDDEN', 'You cannot delete an account with an equal or higher role level.');
    }

    // Nobody knows this password: sign-in is refused as for any wrong one, where a missing hash would fail.
    const unusablePassword = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
    // Conditional on the request read above, so one withdrawn in the meantime is not carried out.
    const result = await User.updateOne(
      { _id: userId, 'deletionRequest.requestedAt': target.deletionRequest.requestedAt },
      {
        $set: { email: `deleted-${userId}@deleted.invalid`, password: unusablePassword, status: 'disabled' },
        $unset: {
          phone: 1,
          passwordHistory: 1,
          twoFactor: 1,
          boundDeviceId: 1,
          deviceBoundAt: 1,
          deviceLockExempt: 1,
          pushTokens: 1,
          joinClaim: 1,
          deletionRequest: 1
        }
      }
    );
    if (result.modifiedCount === 0) {
      return fail(res, 409, 'REQUEST_CHANGED', 'This request was withdrawn or already carried out.');
    }
    await UserSession.deleteMany({ user: userId });

    logger.info(`Account of user ${userId} deleted at their request by user ${req.user!._id}`);
    await logActivity({
      userId: String(req.user!._id),
      userName: req.user!.name || 'Admin',
      action: 'delete',
      resource: `User account: ${target.name}`,
      resourceType: 'user',
      resourceId: userId,
      details: `Deleted the account of ${target.name} at their own request`,
      metadata: { targetUserId: userId, requestedAt: target.deletionRequest.requestedAt },
      category: 'security',
      severity: 'high',
      visibility: 'management',
      ipAddress: req.ip || 'unknown'
    });

    let emailSent = true;
    try {
      await emailService.sendAccountDeleted(target.email);
    } catch (error: any) {
      // The account is gone either way; the reviewer is told to reply by hand.
      emailSent = false;
      logger.warn(`Deletion confirmation email for user ${userId} failed: ${error.message}`);
    }
    return res.status(200).json({ success: true, data: { userId, emailSent } });
  } catch (error: any) {
    logger.error(`Deleting the account of user ${userId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not delete the account. Please try again.' });
  }
};
