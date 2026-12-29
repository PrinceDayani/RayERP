import { NextFunction, Request, Response } from 'express';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import User from '../../models/User';
import { Role } from '../../models/Role';
import Employee from '../hr/employees/Employee';
import { getPolicy } from '../../services/accountSecurity.service';
import { inScope, isApprover, loadViewer, notifyUsers, reviewerUserIdsFor, scopeFor } from '../../services/hierarchyService';
import { isAdmin } from '../../utils/effectivePermissions';
import { logActivity } from '../../utils/activityLogger';
import { escapeRegex } from '../../utils/helpers';
import { logger } from '../../utils/logger';
import { DEVICE_ID_PATTERN, DEVICE_IN_USE_MESSAGE, requestPreviousDeviceId } from './deviceLock';

// Ray Site joining: a new starter signs in with the shared joining login (JOIN_EMAIL / JOIN_PASSWORD),
// picks their name from the staff list, and chooses their own email, password and phone. The account
// stays pending until someone they report to approves it; approval binds that phone to the account.

const JOIN_TOKEN_TYPE = 'join';
const JOIN_TOKEN_EXPIRES_IN = '30m';
const PEOPLE_LIMIT = 10;
const MAX_QUERY_LENGTH = 60;
const MAX_PASSWORD_LENGTH = 128;
const MAX_REASON_LENGTH = 500;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PENDING_ROLE_NAME = 'Pending';
const EMPLOYEE_ROLE_NAME = 'Employee';

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ success: false, code, message });

const joinCredentials = (): { email: string; password: string } | null => {
  const email = process.env.JOIN_EMAIL;
  const password = process.env.JOIN_PASSWORD;
  return email && password ? { email, password } : null;
};

// Digests are equal length whatever the input, so timingSafeEqual never sees a length mismatch.
const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest();
const sameSecret = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

const normaliseEmail = (value: string) => value.trim().toLowerCase();

const fullName = (employee: { firstName?: string; lastName?: string }) =>
  `${employee.firstName ?? ''} ${employee.lastName ?? ''}`.replace(/\s+/g, ' ').trim();

const designationOf = (employee: { position?: string; designation?: string; jobTitle?: string }) =>
  employee.position || employee.designation || employee.jobTitle || null;

const lastFourDigits = (phone?: string | null): string | null => {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
};

/**
 * Which accounts the joining flow may claim. An account is claimable when:
 *   - no joining claim is waiting on it (joinClaim unset);
 *   - nobody has joined with it: joinedAt unset, and it is not an account already in use
 *     (status active, or no status, with a lastLogin);
 *   - an administrator has not disabled it.
 * `prefix` addresses the account fields from a pipeline where the User sits under a sub-key.
 */
const claimableFilter = (prefix = '') => ({
  [`${prefix}joinClaim`]: null,
  [`${prefix}joinedAt`]: null,
  [`${prefix}status`]: { $ne: 'disabled' },
  $nor: [{ [`${prefix}status`]: { $in: ['active', null] }, [`${prefix}lastLogin`]: { $ne: null } }]
});

// Every joining endpoint is off while the shared joining login is not configured.
export const requireJoiningEnabled = (req: Request, res: Response, next: NextFunction) => {
  if (!joinCredentials()) {
    return fail(res, 503, 'JOINING_DISABLED', 'Joining is not open right now. Ask HR for help.');
  }
  next();
};

// The join token from /start. It names no user and opens no session: protect, refresh and the socket
// handshake all refuse it because its type is not theirs.
export const requireJoinToken = (req: Request, res: Response, next: NextFunction) => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    logger.error('JWT_SECRET is not defined in environment variables');
    return res.status(500).json({ success: false, message: 'Server configuration error' });
  }
  const header = req.headers.authorization;
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    const payload = jwt.verify(token, secret, { audience: JOIN_TOKEN_TYPE }) as { type?: string };
    if (payload.type !== JOIN_TOKEN_TYPE) throw new Error('wrong token type');
  } catch {
    return fail(res, 401, 'JOIN_TOKEN_INVALID', 'Your joining session has expired. Please start again.');
  }
  next();
};

// POST /api/auth/join/start
export const startJoin = (req: Request, res: Response) => {
  const credentials = joinCredentials();
  const secret = process.env.JWT_SECRET;
  if (!credentials || !secret) {
    logger.error('Joining start refused: JWT_SECRET or the joining login is not configured');
    return res.status(500).json({ success: false, message: 'Server configuration error' });
  }

  const { email, password } = req.body ?? {};
  const valid =
    typeof email === 'string' &&
    typeof password === 'string' &&
    // Both compared every time, so the response time does not reveal which one was wrong.
    [sameSecret(normaliseEmail(email), normaliseEmail(credentials.email)), sameSecret(password, credentials.password)]
      .every(Boolean);
  if (!valid) {
    logger.warn(`Joining sign-in refused from ${req.ip || 'unknown'}: wrong joining email or password`);
    return fail(res, 401, 'JOIN_INVALID', 'The joining email or password is wrong.');
  }

  const joinToken = jwt.sign({ type: JOIN_TOKEN_TYPE }, secret, {
    audience: JOIN_TOKEN_TYPE,
    expiresIn: JOIN_TOKEN_EXPIRES_IN,
    jwtid: randomUUID()
  } as jwt.SignOptions);
  return res.status(200).json({ success: true, joinToken });
};

// GET /api/auth/join/people?q=
export const searchPeople = async (req: Request, res: Response) => {
  const raw = typeof req.query.q === 'string' ? req.query.q : '';
  const q = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY_LENGTH);
  if (q.length < 3) {
    return fail(res, 400, 'QUERY_TOO_SHORT', 'Type at least 3 letters of your name.');
  }

  try {
    const pattern = new RegExp(escapeRegex(q), 'i');
    const first = { $ifNull: ['$firstName', ''] };
    const last = { $ifNull: ['$lastName', ''] };
    const rows = await Employee.aggregate([
      { $match: { status: 'active', user: { $type: 'objectId' } } },
      // Full name both ways round: the staff register writes many names surname first.
      { $addFields: { _fullName: { $concat: [first, ' ', last] }, _reversedName: { $concat: [last, ' ', first] } } },
      { $match: { $or: [{ firstName: pattern }, { lastName: pattern }, { _fullName: pattern }, { _reversedName: pattern }] } },
      {
        $lookup: {
          from: User.collection.collectionName,
          let: { userId: '$user' },
          pipeline: [
            { $match: { $expr: { $eq: ['$_id', '$$userId'] } } },
            { $project: { phone: 1, status: 1, lastLogin: 1, joinedAt: 1, joinClaim: 1 } }
          ],
          as: 'account'
        }
      },
      { $unwind: '$account' },
      { $match: claimableFilter('account.') },
      { $sort: { firstName: 1, lastName: 1 } },
      { $limit: PEOPLE_LIMIT },
      // The reporting authority's name helps the person confirm they picked themselves
      {
        $lookup: {
          from: Employee.collection.collectionName,
          localField: 'manager',
          foreignField: '_id',
          pipeline: [{ $project: { firstName: 1, lastName: 1 } }],
          as: 'reportsTo'
        }
      },
      {
        $project: {
          firstName: 1, lastName: 1, position: 1, designation: 1, jobTitle: 1, phone: 1,
          accountPhone: '$account.phone', reportsTo: { $first: '$reportsTo' }
        }
      }
    ]);

    return res.status(200).json({
      success: true,
      data: rows.map(row => ({
        employeeId: String(row._id),
        name: fullName(row),
        designation: designationOf(row),
        phoneLast4: lastFourDigits(row.accountPhone) ?? lastFourDigits(row.phone),
        reportsTo: row.reportsTo ? fullName(row.reportsTo) : null
      }))
    });
  } catch (error: any) {
    logger.error(`Joining people search failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not search the staff list. Please try again.' });
  }
};

const managerNameOf = async (managerId: unknown): Promise<string | null> => {
  if (!managerId) return null;
  const manager = await Employee.findById(managerId).select('firstName lastName').lean();
  return manager ? fullName(manager) || null : null;
};

// POST /api/auth/join/claim
export const claimEmployee = async (req: Request, res: Response) => {
  const { employeeId, email: rawEmail, password, deviceId } = req.body ?? {};

  if (typeof employeeId !== 'string' || !/^[a-f0-9]{24}$/i.test(employeeId)) {
    return fail(res, 400, 'EMPLOYEE_INVALID', 'Pick your name from the list.');
  }
  if (typeof rawEmail !== 'string' || rawEmail.length > 254 || !EMAIL_PATTERN.test(normaliseEmail(rawEmail))) {
    return fail(res, 400, 'EMAIL_INVALID', 'Enter a valid email address.');
  }
  const email = normaliseEmail(rawEmail);

  try {
    const { minPasswordLength } = await getPolicy();
    if (typeof password !== 'string' || password.length < minPasswordLength || password.length > MAX_PASSWORD_LENGTH) {
      return fail(res, 400, 'PASSWORD_TOO_SHORT', `Password must be at least ${minPasswordLength} characters.`);
    }
    if (typeof deviceId !== 'string' || !DEVICE_ID_PATTERN.test(deviceId)) {
      return fail(res, 400, 'DEVICE_ID_INVALID', 'This phone could not be identified. Update the app and try again.');
    }
    const joinEmail = process.env.JOIN_EMAIL;
    if (joinEmail && email === normaliseEmail(joinEmail)) {
      return fail(res, 400, 'EMAIL_NOT_ALLOWED', 'Use your own email address, not the joining login.');
    }

    const employee = await Employee.findById(employeeId).select('firstName lastName status user manager').lean();
    if (!employee || employee.status !== 'active' || !employee.user) {
      return fail(res, 404, 'EMPLOYEE_NOT_FOUND', 'This name is not on the staff list. Ask HR for help.');
    }
    const user = await User.findById(employee.user).select('+joinClaim');
    if (!user) {
      return fail(res, 404, 'EMPLOYEE_NOT_FOUND', 'This name is not on the staff list. Ask HR for help.');
    }

    const name = fullName(employee) || user.name;
    const approverName = await managerNameOf(employee.manager);
    const pendingBody = { success: true, status: 'pending', approverName };

    // The same request again (a retry after a dropped connection) gets the same answer.
    if (user.joinClaim && user.status === 'pending_approval' && user.email === email && user.joinClaim.deviceId === deviceId) {
      return res.status(200).json(pendingBody);
    }

    if (!(await User.exists({ _id: user._id, ...claimableFilter() }))) {
      return fail(res, 409, 'ALREADY_CLAIMED', 'Someone has already joined with this name. Ask HR for help.');
    }
    // An address held back for a pending claim (to restore on rejection) counts as in use.
    const emailTaken = await User.exists({
      _id: { $ne: user._id },
      $or: [{ email }, { 'joinClaim.previousEmail': email }]
    });
    if (emailTaken) {
      return fail(res, 409, 'EMAIL_IN_USE', 'This email is already used by another account.');
    }
    // A phone still known to the server by its earlier random id is the same phone.
    const phoneIds = [deviceId, requestPreviousDeviceId(req)].filter((id): id is string => !!id);
    const deviceTaken = await User.exists({
      _id: { $ne: user._id },
      $or: [{ boundDeviceId: { $in: phoneIds } }, { 'joinClaim.deviceId': { $in: phoneIds } }]
    });
    if (deviceTaken) {
      return fail(res, 409, 'DEVICE_IN_USE', DEVICE_IN_USE_MESSAGE);
    }

    // Reserve the account atomically, so two people cannot claim the same name at once.
    const previousEmail = user.email;
    const reserved = await User.updateOne(
      { _id: user._id, email: previousEmail, ...claimableFilter() },
      { $set: { joinClaim: { requestedAt: new Date(), deviceId, previousEmail } } }
    );
    if (reserved.modifiedCount === 0) {
      return fail(res, 409, 'ALREADY_CLAIMED', 'Someone has already joined with this name. Ask HR for help.');
    }

    // Saved through the model so the pre-save hook hashes the password.
    user.email = email;
    user.password = password;
    user.passwordChangedAt = new Date();
    user.status = 'pending_approval';
    try {
      await user.save();
    } catch (error: any) {
      await User.updateOne({ _id: user._id }, { $unset: { joinClaim: 1 } });
      if (error?.code === 11000 && error?.keyPattern?.email) {
        return fail(res, 409, 'EMAIL_IN_USE', 'This email is already used by another account.');
      }
      if (error?.name === 'ValidationError') {
        return fail(res, 400, 'EMAIL_INVALID', 'Enter a valid email address.');
      }
      throw error;
    }

    logger.info(`Joining claim filed for employee ${employeeId} (user ${user._id})`);

    try {
      const reviewers = (await reviewerUserIdsFor(employeeId)).filter(id => id !== String(user._id));
      await notifyUsers(reviewers, {
        type: 'system',
        priority: 'high',
        title: 'Joining request',
        message: `${name} wants to join Ray Site`,
        metadata: { kind: 'join_claim', id: String(user._id), employeeId }
      });
    } catch (error: any) {
      logger.error(`Joining claim ${user._id}: notifying reviewers failed: ${error.message}`);
    }

    return res.status(201).json(pendingBody);
  } catch (error: any) {
    logger.error(`Joining claim for employee ${employeeId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not send your joining request. Please try again.' });
  }
};

// GET /api/auth/join/claims
export const listClaims = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user!._id));
    const admin = await isAdmin(req.user);
    if (!admin && !(await isApprover(viewer))) {
      return fail(res, 403, 'FORBIDDEN', 'Only approvers can see joining requests.');
    }
    const scope = admin ? { all: true, employeeIds: [] } : await scopeFor(viewer);

    const claimants = await User.find({ 'joinClaim.requestedAt': { $exists: true } })
      .select('name email +joinClaim')
      .sort({ 'joinClaim.requestedAt': 1 })
      .limit(200)
      .lean();
    const employees = await Employee.find({ user: { $in: claimants.map(c => c._id) } })
      .select('user firstName lastName position designation jobTitle')
      .lean();
    const employeeByUser = new Map(employees.map(e => [String(e.user), e]));

    const data = claimants
      .map(claimant => ({ claimant, employee: employeeByUser.get(String(claimant._id)) }))
      .filter(({ claimant, employee }) =>
        employee && String(claimant._id) !== String(req.user!._id) && inScope(scope, employee._id))
      .map(({ claimant, employee }) => ({
        userId: String(claimant._id),
        employeeId: String(employee!._id),
        name: fullName(employee!) || claimant.name,
        designation: designationOf(employee!),
        email: claimant.email,
        requestedAt: claimant.joinClaim!.requestedAt
      }));

    return res.status(200).json({ success: true, data });
  } catch (error: any) {
    logger.error(`Listing joining claims failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not load joining requests.' });
  }
};

// POST /api/auth/join/claims/:userId/decide
export const decideClaim = async (req: Request, res: Response) => {
  const { userId } = req.params;
  const { action, reason } = req.body ?? {};
  if (!mongoose.Types.ObjectId.isValid(userId) || !/^[a-f0-9]{24}$/i.test(userId)) {
    return fail(res, 400, 'INVALID_ID', 'Invalid user id.');
  }
  if (action !== 'approve' && action !== 'reject') {
    return fail(res, 400, 'INVALID_ACTION', "Action must be 'approve' or 'reject'.");
  }
  if (reason !== undefined && reason !== null && (typeof reason !== 'string' || reason.length > MAX_REASON_LENGTH)) {
    return fail(res, 400, 'INVALID_REASON', `Reason must be text of at most ${MAX_REASON_LENGTH} characters.`);
  }

  try {
    const callerId = String(req.user!._id);
    if (userId === callerId) {
      return fail(res, 403, 'FORBIDDEN', 'You cannot decide your own joining request.');
    }

    const claimant = await User.findById(userId).select('name role +joinClaim').populate('role', 'name').lean();
    const claim = claimant?.joinClaim;
    if (!claimant || !claim) {
      return fail(res, 404, 'CLAIM_NOT_FOUND', 'This joining request was not found or has already been decided.');
    }
    const employee = await Employee.findOne({ user: userId }).select('_id').lean();
    if (!employee) {
      return fail(res, 404, 'CLAIM_NOT_FOUND', 'This joining request was not found or has already been decided.');
    }

    if (!(await isAdmin(req.user))) {
      const scope = await scopeFor(await loadViewer(callerId));
      if (!inScope(scope, employee._id)) {
        return fail(res, 403, 'FORBIDDEN', 'This person does not report to you.');
      }
    }

    // Conditional on the claim still being the one read, so two reviewers cannot both decide it.
    const pending = { _id: userId, 'joinClaim.requestedAt': claim.requestedAt };
    const now = new Date();
    let status: 'active' | 'inactive';

    if (action === 'approve') {
      if (await User.exists({ _id: { $ne: userId }, boundDeviceId: claim.deviceId })) {
        return fail(res, 409, 'DEVICE_IN_USE', DEVICE_IN_USE_MESSAGE);
      }
      const set: Record<string, unknown> = {
        status: 'active',
        joinedAt: now,
        boundDeviceId: claim.deviceId,
        deviceBoundAt: now
      };
      if ((claimant.role as any)?.name === PENDING_ROLE_NAME) {
        const employeeRole = await Role.findOne({ name: EMPLOYEE_ROLE_NAME }).select('_id').lean();
        if (employeeRole) {
          set.role = employeeRole._id;
        } else {
          logger.warn(`Joining approval for user ${userId}: no '${EMPLOYEE_ROLE_NAME}' role exists; role left as ${PENDING_ROLE_NAME}`);
        }
      }
      try {
        const result = await User.updateOne(pending, { $set: set, $unset: { joinClaim: 1 } });
        if (result.modifiedCount === 0) {
          return fail(res, 409, 'CLAIM_ALREADY_DECIDED', 'This joining request has already been decided.');
        }
      } catch (error: any) {
        if (error?.code === 11000 && error?.keyPattern?.boundDeviceId) {
          return fail(res, 409, 'DEVICE_IN_USE', DEVICE_IN_USE_MESSAGE);
        }
        throw error;
      }
      status = 'active';
      await notifyUsers([userId], {
        type: 'success',
        priority: 'high',
        title: 'Welcome to Ray Site',
        message: 'Your joining request was approved. You can now sign in with your email and password.',
        metadata: { kind: 'join_claim', id: userId, status: 'approved' }
      });
    } else {
      // The name goes back on the joining list: original email restored, chosen password removed.
      const result = await User.updateOne(pending, {
        $set: { email: claim.previousEmail, status: 'inactive' },
        $unset: { password: 1, joinClaim: 1 }
      });
      if (result.modifiedCount === 0) {
        return fail(res, 409, 'CLAIM_ALREADY_DECIDED', 'This joining request has already been decided.');
      }
      status = 'inactive';
    }

    logger.info(`Joining claim for user ${userId} ${action === 'approve' ? 'approved' : 'rejected'} by user ${callerId}${reason ? ' with a reason' : ''}`);
    return res.status(200).json({ success: true, data: { userId, status } });
  } catch (error: any) {
    logger.error(`Deciding joining claim for user ${userId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not save the decision. Please try again.' });
  }
};

// POST /api/auth/devices/:employeeId/reset
/**
 * Who may clear an account's phone lock: an administrator (any account, their own included), or
 * the person the account's employee reports to, directly or up the line. Nobody else clears their own.
 */
const mayResetPhoneLock = async (
  req: Request,
  userId: string,
  employee: { _id: unknown; manager?: unknown } | null
): Promise<boolean> => {
  if (await isAdmin(req.user)) return true;
  const callerId = String(req.user!._id);
  if (!employee || userId === callerId) return false;
  const viewer = await loadViewer(callerId);
  const self = viewer.employee ? String(viewer.employee._id) : undefined;
  return (!!self && String(employee.manager) === self) || inScope(await scopeFor(viewer), employee._id);
};

/** Clears the lock and tells the person; false when the account had no phone lock. */
const clearPhoneLock = async (req: Request, userId: string, employeeId?: unknown): Promise<boolean> => {
  const result = await User.updateOne(
    { _id: userId, boundDeviceId: { $exists: true } },
    { $unset: { boundDeviceId: 1, deviceBoundAt: 1 } }
  );
  if (result.modifiedCount === 0) return false;
  logger.info(`Phone lock for user ${userId} reset by user ${req.user!._id}`);
  await notifyUsers([userId], {
    type: 'info',
    title: 'Phone lock reset',
    message: `${req.user!.name || 'Your manager'} reset your Ray Site phone lock. Sign in on your new phone.`,
    metadata: { kind: 'device_reset', id: employeeId ? String(employeeId) : userId }
  });
  return true;
};

const PHONE_LOCK_FORBIDDEN = 'Only the person they report to, or an administrator, can reset this phone lock.';

// POST /api/auth/devices/:employeeId/reset (Ray Site, by employee)
export const resetDevice = async (req: Request, res: Response) => {
  const { employeeId } = req.params;
  if (!/^[a-f0-9]{24}$/i.test(employeeId)) {
    return fail(res, 400, 'INVALID_ID', 'Invalid employee id.');
  }

  try {
    const employee = await Employee.findById(employeeId).select('user manager').lean();
    if (!employee || !employee.user) {
      return fail(res, 404, 'EMPLOYEE_NOT_FOUND', 'Employee not found.');
    }
    const userId = String(employee.user);
    if (!(await mayResetPhoneLock(req, userId, employee))) {
      return fail(res, 403, 'FORBIDDEN', PHONE_LOCK_FORBIDDEN);
    }
    const hadLock = await clearPhoneLock(req, userId, employee._id);
    return res.status(200).json({ success: true, data: { reset: true, hadLock } });
  } catch (error: any) {
    logger.error(`Resetting the phone lock for employee ${employeeId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not reset the phone lock. Please try again.' });
  }
};

// POST /api/auth/devices/users/:userId/reset (ERP User Management, by account; works without an Employee, e.g. Root)
export const resetUserDevice = async (req: Request, res: Response) => {
  const { userId } = req.params;
  if (!/^[a-f0-9]{24}$/i.test(userId)) {
    return fail(res, 400, 'INVALID_ID', 'Invalid user id.');
  }

  try {
    if (!(await User.exists({ _id: userId }))) {
      return fail(res, 404, 'USER_NOT_FOUND', 'User not found.');
    }
    const employee = await Employee.findOne({ user: userId }).select('manager').lean();
    if (!(await mayResetPhoneLock(req, userId, employee))) {
      return fail(res, 403, 'FORBIDDEN', PHONE_LOCK_FORBIDDEN);
    }
    const hadLock = await clearPhoneLock(req, userId, employee?._id);
    return res.status(200).json({ success: true, data: { reset: true, hadLock } });
  } catch (error: any) {
    logger.error(`Resetting the phone lock for user ${userId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not reset the phone lock. Please try again.' });
  }
};

// PUT /api/auth/devices/users/:userId/exemption  { exempt: boolean }
export const setDeviceLockExemption = async (req: Request, res: Response) => {
  const { userId } = req.params;
  const exempt = req.body?.exempt;
  if (!/^[a-f0-9]{24}$/i.test(userId)) {
    return fail(res, 400, 'INVALID_ID', 'Invalid user id.');
  }
  if (typeof exempt !== 'boolean') {
    return fail(res, 400, 'INVALID_EXEMPT', 'exempt must be true or false.');
  }

  try {
    if (!(await isAdmin(req.user))) {
      return fail(res, 403, 'FORBIDDEN', 'Only an administrator can change a phone lock exemption.');
    }
    const target = await User.findById(userId).select('name role').populate('role').lean();
    if (!target) {
      return fail(res, 404, 'USER_NOT_FOUND', 'User not found.');
    }
    if (exempt && (await isAdmin(target))) {
      return fail(res, 403, 'ADMIN_ACCOUNT', 'Administrator accounts must stay locked to one phone.');
    }

    // Ending an exemption leaves no phone bound: the next app sign-in locks the account again.
    const result = await User.updateOne(
      exempt ? { _id: userId, deviceLockExempt: { $ne: true } } : { _id: userId, deviceLockExempt: true },
      exempt
        ? { $set: { deviceLockExempt: true }, $unset: { boundDeviceId: 1, deviceBoundAt: 1 } }
        : { $unset: { deviceLockExempt: 1 } }
    );
    if (result.modifiedCount > 0) {
      logger.info(`Phone lock exemption for user ${userId} turned ${exempt ? 'on' : 'off'} by user ${req.user!._id}`);
      await logActivity({
        userId: String(req.user!._id),
        userName: req.user!.name || 'Admin',
        action: 'update',
        resource: `Phone lock: ${target.name}`,
        resourceType: 'user',
        resourceId: userId,
        details: exempt
          ? `Allowed ${target.name} to sign in to Ray Site from any phone`
          : `Locked ${target.name} to one phone again in Ray Site`,
        metadata: { targetUserId: userId, exempt },
        category: 'security',
        severity: 'high',
        visibility: 'management',
        ipAddress: req.ip || 'unknown'
      });
    }
    return res.status(200).json({ success: true, data: { userId, exempt } });
  } catch (error: any) {
    logger.error(`Changing the phone lock exemption for user ${userId} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not change the phone lock. Please try again.' });
  }
};
