//path: backend/src/controllers/authController.ts

import { Request, Response } from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import User, { IUser } from '../models/User';
import LoginOtp from '../models/LoginOtp';
import { Role } from '../models/Role';
import Notification from '../models/Notification';
import emailService from '../services/emailService';
import { logger } from '../utils/logger';
import { normalizePhone, maskPhone, isDuplicatePhoneError, INVALID_PHONE_MESSAGE, DUPLICATE_PHONE_MESSAGE } from '../utils/phone';
import { getEffectivePermissions } from '../utils/effectivePermissions';
import { seedDefaultRoles, ensureRootRole, ensurePendingRole } from '../utils/seedDefaultRoles';
import { generateDeviceFingerprint, compareFingerprints, isSuspiciousChange } from '../utils/deviceFingerprint';
import { checkLoginDevice, isOtherDevice } from '../modules/joining/deviceLock';
import {
  getPolicy,
  isLocked,
  registerFailedLogin,
  clearLoginFailures,
  validatePasswordAgainstPolicy,
  isPasswordReused,
  recordPasswordInHistory,
  verifyTotp,
  consumeRecoveryCode,
  decryptSecret
} from '../services/accountSecurity.service';

const MIN_PASSWORD_LENGTH = 8;

// Window in which the second factor must be presented after a correct password.
const MFA_TOKEN_EXPIRES_IN = '5m';

// How long the refresh token replaced by a rotation is still accepted, so two tabs
// refreshing at the same moment don't sign the user out.
const REFRESH_ROTATION_GRACE_MS = 60 * 1000;

// Credentials, codes and tokens must arrive as plain strings. An object such as
// {"$regex": "^a"} would otherwise reach a query as an operator.
const hasNonString = (...values: unknown[]) =>
  values.some(value => value !== undefined && value !== null && typeof value !== 'string');

const INVALID_INPUT = { success: false, message: 'Invalid input: expected text values' };

// Create a user on behalf of an authenticated Admin/Root
export const register = async (req: Request, res: Response) => {
  try {
    const { name, email, password, roleId, phone } = req.body;

    // This handler is mounted behind `protect`; an anonymous caller must never reach it.
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Authentication required'
      });
    }

    if (hasNonString(name, email, password, roleId, phone)) {
      return res.status(400).json(INVALID_INPUT);
    }

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields'
      });
    }

    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
      });
    }

    if (!roleId || !mongoose.Types.ObjectId.isValid(roleId)) {
      return res.status(400).json({
        success: false,
        message: 'A valid role must be specified'
      });
    }

    const normalizedPhone = phone ? normalizePhone(phone) : undefined;
    if (phone && !normalizedPhone) {
      return res.status(400).json({ success: false, message: INVALID_PHONE_MESSAGE });
    }

    // Check if user already exists
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email'
      });
    }

    const role = await Role.findById(roleId);
    if (!role) {
      return res.status(400).json({
        success: false,
        message: 'Invalid role specified'
      });
    }

    if (role.name?.toLowerCase() === 'root') {
      return res.status(403).json({
        success: false,
        message: 'Cannot assign Root role. Only one Root user is allowed.'
      });
    }

    const currentUserRole = await Role.findById((req.user as any).role);
    if (!currentUserRole || role.level >= currentUserRole.level) {
      return res.status(403).json({
        success: false,
        message: 'You cannot create users with equal or higher role level'
      });
    }

    const user = await User.create({
      name,
      email,
      password,
      phone: normalizedPhone,
      role: role._id,
      status: 'active'
    });

    const populatedUser = await User.findById(user._id).populate('role').select('-password');

    logger.info(`User created by ${(req.user as any)._id}: ${email} with role: ${role.name}`);

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      user: populatedUser,
    });
  } catch (error: any) {
    if (isDuplicatePhoneError(error)) {
      return res.status(409).json({ success: false, message: DUPLICATE_PHONE_MESSAGE });
    }
    logger.error(`Registration error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'An error occurred during registration',
    });
  }
};

/**
 * Public bootstrap of the very first (Root) user. Refuses once any user exists,
 * so it cannot be used to self-provision against an initialised system.
 */
export const initialSetup = async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;

    const usersCount = await User.countDocuments();
    if (usersCount > 0) {
      logger.warn(`Initial-setup attempt against an initialised system from ${req.ip}`);
      return res.status(403).json({
        success: false,
        message: 'System is already initialised. Initial setup is no longer available.'
      });
    }

    if (hasNonString(name, email, password)) {
      return res.status(400).json(INVALID_INPUT);
    }

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields'
      });
    }

    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
      });
    }

    await seedDefaultRoles();

    const rootRole = await ensureRootRole();
    if (!rootRole) {
      return res.status(500).json({
        success: false,
        message: 'System error: Root role not found'
      });
    }

    const user = await User.create({
      name,
      email,
      password,
      role: rootRole._id,
      status: 'active'
    });

    const populatedUser = await User.findById(user._id).populate('role').select('-password');

    logger.info(`Initial setup completed, Root user created: ${email}`);

    res.status(201).json({
      success: true,
      message: 'Root account created successfully',
      user: populatedUser,
    });
  } catch (error: any) {
    logger.error(`Initial setup error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'An error occurred during initial setup',
    });
  }
};

/**
 * Public self-registration. The account is inert until an Admin/Root approves it:
 * it holds the Pending role (level 0, no permissions) and status pending_approval,
 * which login rejects. Any client-supplied roleId is ignored by design.
 */
export const publicSignup = async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;

    if (hasNonString(name, email, password)) {
      return res.status(400).json(INVALID_INPUT);
    }

    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Please provide your name, email and password'
      });
    }

    if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters`
      });
    }

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: 'An account with this email already exists'
      });
    }

    const pendingRole = await ensurePendingRole();
    if (!pendingRole) {
      logger.error('Signup blocked: Pending role could not be resolved');
      return res.status(503).json({
        success: false,
        message: 'Registration is temporarily unavailable. Please try again later.'
      });
    }

    const user = await User.create({
      name,
      email,
      password,
      role: pendingRole._id,
      status: 'pending_approval'
    });

    logger.info(`Signup pending approval: ${user.email}`);

    await notifyApproversOfSignup(user._id.toString(), user.name, user.email);

    res.status(201).json({
      success: true,
      pending: true,
      message: 'Account created. An administrator must approve it before you can sign in.',
    });
  } catch (error: any) {
    logger.error(`Signup error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: 'An error occurred during registration',
    });
  }
};

/**
 * Best-effort fan-out to approvers. Never throws: a notification or mail failure
 * must not roll back a successful signup.
 */
const notifyApproversOfSignup = async (userId: string, name: string, email: string) => {
  try {
    const approverRoles = await Role.find({ level: { $gte: 80 } }).select('_id');
    if (approverRoles.length === 0) return;

    const approvers = await User.find({
      role: { $in: approverRoles.map(r => r._id) },
      status: 'active'
    }).select('_id email');

    if (approvers.length === 0) return;

    await Notification.insertMany(
      approvers.map(a => ({
        userId: a._id,
        type: 'system' as const,
        title: 'New account awaiting approval',
        message: `${name} (${email}) signed up and is waiting for approval.`,
        priority: 'high' as const,
        actionUrl: '/dashboard/users',
        metadata: { pendingUserId: userId }
      }))
    );

    const { default: emailService } = await import('../services/emailService');
    await Promise.all(
      approvers
        .filter(a => a.email)
        .map(a =>
          emailService
            .sendAccountPendingApproval(a.email, name, email)
            .catch((err: any) =>
              logger.warn(`Approval email failed for ${a.email}: ${err.message}`)
            )
        )
    );
  } catch (error: any) {
    logger.warn(`Failed to notify approvers of signup: ${error.message}`);
  }
};

/**
* Check if system requires initial setup (no users exist)
*/
export const checkInitialSetup = async (req: Request, res: Response) => {
  try {
    // Check if any users exist in the system
    const usersCount = await User.countDocuments();
    const isInitialSetup = usersCount === 0;

    res.status(200).json({
      success: true,
      isInitialSetup
    });
  } catch (error: any) {
    logger.error(`Check initial setup error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error checking initial setup status',
    });
  }
};

type LoginMethod = 'password' | 'two_factor' | 'phone' | 'email_otp';

// Account-status gate shared by every login method: the 403 body, or null when the user may sign in.
const accountBlock = (user: IUser): { message: string; code: string } | null => {
  switch (user.status || 'active') {
    case 'disabled':
      return { message: 'Your account has been disabled. Please contact administrator.', code: 'ACCOUNT_DISABLED' };
    case 'inactive':
      return { message: 'Your account is inactive. Please contact administrator.', code: 'ACCOUNT_INACTIVE' };
    case 'pending_approval':
      return { message: 'Your account is pending approval. Please wait for administrator approval.', code: 'ACCOUNT_PENDING_APPROVAL' };
    default:
      return null;
  }
};

// Issues tokens, records the session (2-session limit), sets cookies and sends the login response.
// Every login method ends here so web and the Ray Site app get identical sessions.
const issueSession = async (req: Request, res: Response, user: IUser, method: LoginMethod) => {
  // Update last login
  user.lastLogin = new Date();
  await user.save();

  // Generate JWT token
  const token = user.generateAuthToken();
  const refreshToken = user.generateRefreshToken();

  // Generate device fingerprint
  const deviceFingerprint = generateDeviceFingerprint(req as any);

  // Create session with 2-session limit
  const UserSession = (await import('../models/UserSession')).default;
  const tokenHash = UserSession.hashToken(token);
  const refreshTokenHash = UserSession.hashToken(refreshToken);
  const userAgent = req.headers['user-agent'] || 'Unknown';
  const deviceInfo = UserSession.parseUserAgent(userAgent);
  const ipAddress = req.ip || req.socket.remoteAddress || 'Unknown';

  // Get JWT expiration
  const jwtRefreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '7d';
  const expiresAt = new Date();
  if (jwtRefreshExpiresIn.endsWith('d')) {
    expiresAt.setDate(expiresAt.getDate() + parseInt(jwtRefreshExpiresIn));
  } else if (jwtRefreshExpiresIn.endsWith('h')) {
    expiresAt.setHours(expiresAt.getHours() + parseInt(jwtRefreshExpiresIn));
  }

  // Create new session
  await UserSession.create({
    user: user._id,
    tokenHash,
    refreshTokenHash,
    deviceInfo: {
      userAgent,
      deviceType: deviceInfo.deviceType,
      browser: deviceInfo.browser,
      os: deviceInfo.os
    },
    deviceFingerprint,
    ipAddress,
    expiresAt
  });

  // Enforce 2-session limit: delete oldest sessions if more than 2
  const userSessions = await UserSession.find({
    user: user._id,
    isActive: true,
    expiresAt: { $gt: new Date() }
  }).sort({ createdAt: 1 }); // Sort by oldest first

  if (userSessions.length > 2) {
    const sessionsToDelete = userSessions.slice(0, userSessions.length - 2);
    await UserSession.deleteMany({
      _id: { $in: sessionsToDelete.map(s => s._id) }
    });
    logger.info(`Revoked ${sessionsToDelete.length} old session(s) for user ${user.email}`);
  }

  const nodeEnv = process.env.NODE_ENV;
  if (!nodeEnv) {
    logger.error('NODE_ENV environment variable is required');
    return res.status(500).json({
      success: false,
      message: 'Server configuration error'
    });
  }

  // Set HTTP-only cookies with the tokens
  res.cookie('token', token, {
    httpOnly: true,
    secure: nodeEnv === 'production',
    sameSite: nodeEnv === 'production' ? 'strict' : 'lax',
    maxAge: 15 * 60 * 1000, // 15 minutes
    path: '/'
  });

  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    secure: nodeEnv === 'production',
    sameSite: nodeEnv === 'production' ? 'strict' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/'
  });

  // Create clean user object for response (remove password)
  const userResponse = {
    _id: user._id,
    name: user.name,
    email: user.email,
    role: user.role,
    effectivePermissions: Array.from(await getEffectivePermissions(user)),
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };

  logger.info(`User logged in successfully (${method}): ${user.email}`);

  // Log login activity with device fingerprint
  const { logActivity } = await import('../utils/activityLogger');
  await logActivity({
    userId: user._id.toString(),
    userName: user.name,
    action: 'login',
    resource: 'User Session',
    resourceType: 'auth',
    details: `User ${user.name} logged in successfully`,
    metadata: {
      email: user.email,
      role: (user.role as any)?.name,
      method,
      loginTime: new Date().toISOString(),
      deviceFingerprint: deviceFingerprint.hash,
      deviceType: deviceInfo.deviceType,
      browser: deviceInfo.browser,
      os: deviceInfo.os,
      fingerprintConfidence: deviceFingerprint.confidence
    },
    category: 'security',
    severity: 'low',
    ipAddress: req.ip || req.socket.remoteAddress || 'unknown'
  });

  // Emit real-time activity
  const { RealTimeEmitter } = await import('../utils/realTimeEmitter');
  await RealTimeEmitter.emitActivityLog({
    type: 'auth',
    message: `${user.name} logged in`,
    user: user.name,
    userId: user._id.toString(),
    metadata: { email: user.email, role: (user.role as any)?.name }
  });

  return res.status(200).json({
    success: true,
    message: 'Login successful',
    user: userResponse,
    token,
    refreshToken,
  });
};

// Login user
export const login = async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body;

    if (hasNonString(email, password)) {
      logger.warn('Login attempt with non-text email or password');
      return res.status(400).json(INVALID_INPUT);
    }

    logger.info(`Login attempt for email: ${email}`);

    // Check if email and password are provided
    if (!email || !password) {
      logger.warn('Login attempt without email or password');
      return res.status(400).json({
        success: false,
        message: 'Please provide email and password'
      });
    }

    // Find user by email and include password in the result
    const user = await User.findOne({ email })
      .select('+password +failedLoginAttempts +lockedUntil')
      .populate('role');

    // Check if user exists
    if (!user) {
      logger.warn(`Login attempt for non-existent user: ${email}`);
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const policy = await getPolicy();

    // Evaluated before the password so a locked account cannot be used as an
    // oracle for whether a guessed password was correct.
    if (isLocked(user)) {
      logger.warn(`Login attempt on locked account: ${email}`);
      return res.status(423).json({
        success: false,
        message: 'Account temporarily locked after too many failed attempts. Try again later.',
        code: 'ACCOUNT_LOCKED',
        lockedUntil: user.lockedUntil
      });
    }

    // Check if password is correct. A rejected joining claim leaves the account without one.
    const isPasswordCorrect = !!user.password && (await user.comparePassword(password));
    if (!isPasswordCorrect) {
      const lockedUntil = await registerFailedLogin(user, policy);
      logger.warn(`Invalid password for user: ${email}`);

      if (lockedUntil) {
        return res.status(423).json({
          success: false,
          message: 'Account temporarily locked after too many failed attempts. Try again later.',
          code: 'ACCOUNT_LOCKED',
          lockedUntil
        });
      }

      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const block = accountBlock(user);
    if (block) {
      logger.warn(`Login blocked (${block.code}) for user: ${email}`);
      return res.status(403).json({ success: false, ...block });
    }

    // Ray Site phone lock. A two-factor account is bound only after the second factor.
    const deviceRefusal = await checkLoginDevice(req, user._id.toString(), !user.twoFactor?.enabled);
    if (deviceRefusal) {
      logger.warn(`Login refused (${deviceRefusal.body.code}) for user ${user._id}`);
      return res.status(deviceRefusal.status).json(deviceRefusal.body);
    }

    await clearLoginFailures(user);

    // Credentials are proven but the session is withheld until the second
    // factor is presented. The interim token is purpose-scoped and short-lived,
    // and `protect` rejects it because it is not an access token.
    if (user.twoFactor?.enabled) {
      const jwtSecret = process.env.JWT_SECRET;
      if (!jwtSecret) {
        logger.error('JWT_SECRET is not defined in environment variables');
        return res.status(500).json({ success: false, message: 'Server configuration error' });
      }

      const mfaToken = jwt.sign({ id: user._id.toString(), type: 'mfa' }, jwtSecret, {
        expiresIn: MFA_TOKEN_EXPIRES_IN
      } as jwt.SignOptions);

      logger.info(`Password accepted for ${email}; awaiting two-factor verification`);

      // success stays false because no session was issued and there is no
      // token in this response. A client that has not been taught about the
      // second step then reports the message instead of storing an undefined
      // token. See CLAUDE.md 14.19 for the mobile contract.
      return res.status(200).json({
        success: false,
        requiresTwoFactor: true,
        code: 'TWO_FACTOR_REQUIRED',
        message: 'Enter the code from your authenticator app',
        mfaToken
      });
    }

    return await issueSession(req, res, user, 'password');
  } catch (error: any) {
    logger.error(`Login error for ${req.body?.email}: ${error.message}`, error);
    return res.status(500).json({
      success: false,
      message: 'An error occurred during login. Please try again.',
    });
  }
};

const ACCOUNT_LOCKED_MESSAGE = 'Account temporarily locked after too many failed attempts. Try again later.';

// The default app only: push notifications use their own named app (utils/pushSender).
const firebaseAuth = () =>
  getAuth(getApps().find(app => app.name === '[DEFAULT]') ?? initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID }));

// The SMS code must have been entered just now; an older (still unexpired) ID token is not accepted.
const PHONE_AUTH_MAX_AGE_SECONDS = 10 * 60;

// Login with a phone number verified by Firebase Phone Auth (SMS OTP)
export const loginWithPhone = async (req: Request, res: Response) => {
  if (!process.env.FIREBASE_PROJECT_ID) {
    return res.status(503).json({
      success: false,
      message: 'SMS sign-in is not set up yet. Use the email code or your password.',
      code: 'SMS_LOGIN_UNAVAILABLE'
    });
  }
  const { idToken } = req.body;
  if (typeof idToken !== 'string' || !idToken) {
    return res.status(400).json({ success: false, message: 'Missing phone verification token' });
  }

  let phone: string;
  try {
    const decoded = await firebaseAuth().verifyIdToken(idToken);
    const fresh = Date.now() / 1000 - decoded.auth_time < PHONE_AUTH_MAX_AGE_SECONDS;
    if (decoded.firebase?.sign_in_provider !== 'phone' || !decoded.phone_number || !fresh) {
      return res.status(401).json({ success: false, message: 'Phone verification expired. Please request a new code.' });
    }
    phone = decoded.phone_number;
  } catch (error: any) {
    logger.warn(`Phone login rejected: invalid Firebase token (${error.code || error.message})`);
    return res.status(401).json({ success: false, message: 'Phone verification failed. Please request a new code.' });
  }

  try {
    const user = await User.findOne({ phone }).select('+lockedUntil').populate('role');
    if (!user) {
      logger.warn(`Phone login for unregistered number ${maskPhone(phone)}`);
      return res.status(401).json({
        success: false,
        message: 'No account uses this phone number. Ask HR to add it to your account.',
        code: 'PHONE_NOT_REGISTERED'
      });
    }

    const block = accountBlock(user);
    if (block) {
      logger.warn(`Phone login blocked (${block.code}) for ${maskPhone(phone)}`);
      return res.status(403).json({ success: false, ...block });
    }
    if (isLocked(user)) {
      return res.status(423).json({ success: false, message: ACCOUNT_LOCKED_MESSAGE, code: 'ACCOUNT_LOCKED', lockedUntil: user.lockedUntil });
    }
    const deviceRefusal = await checkLoginDevice(req, user._id.toString(), true);
    if (deviceRefusal) {
      logger.warn(`Phone login refused (${deviceRefusal.body.code}) for ${maskPhone(phone)}`);
      return res.status(deviceRefusal.status).json(deviceRefusal.body);
    }

    return await issueSession(req, res, user, 'phone');
  } catch (error: any) {
    logger.error(`Phone login error for ${maskPhone(phone)}: ${error.message}`);
    return res.status(500).json({ success: false, message: 'An error occurred during login. Please try again.' });
  }
};

const EMAIL_OTP_MINUTES = 10;
const EMAIL_OTP_MAX_ATTEMPTS = 5;
const EMAIL_OTP_RESEND_SECONDS = 60;
const EMAIL_OTP_MAX_SENDS_PER_HOUR = 5;
const HOUR_MS = 60 * 60 * 1000;
// Same reply whether or not the number is registered, so the endpoint cannot be used to look up staff.
const EMAIL_OTP_SENT = 'If this number is registered, a login code has been sent to its email.';

// Email a login code to the account that owns this phone (fallback when the SMS does not arrive)
export const requestEmailOtp = async (req: Request, res: Response) => {
  const phone = normalizePhone(req.body?.phone);
  if (!phone) {
    return res.status(400).json({ success: false, message: 'Enter a valid mobile number' });
  }

  try {
    const user = await User.findOne({ phone }).select('_id email status +lockedUntil');
    if (!user || accountBlock(user) || isLocked(user)) {
      return res.status(200).json({ success: true, message: EMAIL_OTP_SENT });
    }

    const now = new Date();
    const existing = await LoginOtp.findOne({ user: user._id });
    const windowActive = !!existing && now.getTime() - existing.windowStartedAt.getTime() < HOUR_MS;
    const sendCount = windowActive ? existing.sendCount : 0;
    const windowStartedAt = windowActive ? existing.windowStartedAt : now;
    const coolingDown = !!existing && now.getTime() - existing.lastSentAt.getTime() < EMAIL_OTP_RESEND_SECONDS * 1000;

    if (coolingDown || sendCount >= EMAIL_OTP_MAX_SENDS_PER_HOUR) {
      logger.warn(`Email login code throttled for ${maskPhone(phone)}`);
      return res.status(200).json({ success: true, message: EMAIL_OTP_SENT });
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const codeExpiresAt = new Date(now.getTime() + EMAIL_OTP_MINUTES * 60 * 1000);
    await LoginOtp.updateOne(
      { user: user._id },
      {
        codeHash: await bcrypt.hash(code, 10),
        codeExpiresAt,
        attempts: 0,
        sendCount: sendCount + 1,
        windowStartedAt,
        lastSentAt: now,
        purgeAt: new Date(Math.max(windowStartedAt.getTime() + HOUR_MS, codeExpiresAt.getTime())),
      },
      { upsert: true }
    );

    await emailService.sendLoginOtp(user.email, code, EMAIL_OTP_MINUTES);
    logger.info(`Email login code sent for ${maskPhone(phone)}`);
    return res.status(200).json({ success: true, message: EMAIL_OTP_SENT });
  } catch (error: any) {
    logger.error(`Email login code failed for ${maskPhone(phone)}: ${error.message}`);
    return res.status(503).json({
      success: false,
      message: 'Could not send the email code right now. Try the SMS code or your password.'
    });
  }
};

/**
 * Second step of login for accounts with two-factor enabled. Exchanges the
 * short-lived MFA token plus a TOTP code (or a single-use recovery code) for a
 * real session.
 */
export const verifyTwoFactorLogin = async (req: Request, res: Response) => {
  try {
    const { mfaToken, code, recoveryCode } = req.body;

    if (hasNonString(mfaToken, code, recoveryCode)) {
      return res.status(400).json(INVALID_INPUT);
    }

    if (!mfaToken || (!code && !recoveryCode)) {
      return res.status(400).json({
        success: false,
        message: 'Provide the two-factor token and an authenticator or recovery code'
      });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      logger.error('JWT_SECRET is not defined in environment variables');
      return res.status(500).json({ success: false, message: 'Server configuration error' });
    }

    let payload: { id: string; type: string };
    try {
      payload = jwt.verify(mfaToken, jwtSecret) as { id: string; type: string };
    } catch {
      return res.status(401).json({
        success: false,
        message: 'Two-factor session expired. Please sign in again.',
        code: 'MFA_TOKEN_INVALID'
      });
    }

    if (payload.type !== 'mfa') {
      return res.status(401).json({ success: false, message: 'Invalid token type', code: 'INVALID_TOKEN_TYPE' });
    }

    const user = await User.findById(payload.id)
      .select('+twoFactor.secret +twoFactor.recoveryCodes +failedLoginAttempts +lockedUntil')
      .populate('role');

    if (!user || !user.twoFactor?.enabled || !user.twoFactor.secret) {
      return res.status(401).json({ success: false, message: 'Two-factor authentication is not active for this account' });
    }

    const policy = await getPolicy();

    if (isLocked(user)) {
      return res.status(423).json({
        success: false,
        message: 'Account temporarily locked after too many failed attempts. Try again later.',
        code: 'ACCOUNT_LOCKED',
        lockedUntil: user.lockedUntil
      });
    }

    let verified = false;

    if (recoveryCode) {
      const remaining = consumeRecoveryCode(recoveryCode, user.twoFactor.recoveryCodes || []);
      if (remaining) {
        user.twoFactor.recoveryCodes = remaining;
        user.markModified('twoFactor');
        await user.save();
        verified = true;
        logger.warn(`Recovery code used for ${user.email}; ${remaining.length} remaining`);
      }
    } else {
      verified = await verifyTotp(code, decryptSecret(user.twoFactor.secret));
    }

    if (!verified) {
      // Second-factor guesses count toward the same lockout budget as passwords.
      const lockedUntil = await registerFailedLogin(user, policy);
      logger.warn(`Failed two-factor verification for ${user.email}`);

      if (lockedUntil) {
        return res.status(423).json({
          success: false,
          message: 'Account temporarily locked after too many failed attempts. Try again later.',
          code: 'ACCOUNT_LOCKED',
          lockedUntil
        });
      }

      return res.status(401).json({ success: false, message: 'Invalid verification code' });
    }

    const deviceRefusal = await checkLoginDevice(req, user._id.toString(), true);
    if (deviceRefusal) {
      logger.warn(`Two-factor login refused (${deviceRefusal.body.code}) for user ${user._id}`);
      return res.status(deviceRefusal.status).json(deviceRefusal.body);
    }

    await clearLoginFailures(user);
    return await issueSession(req, res, user, 'two_factor');
  } catch (error: any) {
    logger.error(`Two-factor verification error: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'An error occurred during verification. Please try again.'
    });
  }
};

// Sign in with the emailed login code
export const verifyEmailOtp = async (req: Request, res: Response) => {
  const phone = normalizePhone(req.body?.phone);
  const code = req.body?.code;
  if (!phone || typeof code !== 'string' || !/^\d{6}$/.test(code)) {
    return res.status(400).json({ success: false, message: 'Enter the 6-digit code from the email' });
  }
  const invalid = () => res.status(401).json({ success: false, message: 'Invalid or expired code. Request a new one.' });

  try {
    const user = await User.findOne({ phone }).select('+lockedUntil').populate('role');
    if (!user) return invalid();

    // Count the attempt before comparing, so parallel guesses cannot exceed the limit.
    const otp = await LoginOtp.findOneAndUpdate(
      {
        user: user._id,
        codeHash: { $exists: true },
        codeExpiresAt: { $gt: new Date() },
        attempts: { $lt: EMAIL_OTP_MAX_ATTEMPTS }
      },
      { $inc: { attempts: 1 } },
      { new: true }
    );
    if (!otp || !(await bcrypt.compare(code, otp.codeHash))) {
      logger.warn(`Email login code rejected for ${maskPhone(phone)}`);
      return invalid();
    }

    // One-time use
    await LoginOtp.updateOne({ _id: otp._id }, { $unset: { codeHash: 1, codeExpiresAt: 1 } });

    const block = accountBlock(user);
    if (block) {
      logger.warn(`Email-code login blocked (${block.code}) for ${maskPhone(phone)}`);
      return res.status(403).json({ success: false, ...block });
    }
    if (isLocked(user)) {
      return res.status(423).json({ success: false, message: ACCOUNT_LOCKED_MESSAGE, code: 'ACCOUNT_LOCKED', lockedUntil: user.lockedUntil });
    }
    const deviceRefusal = await checkLoginDevice(req, user._id.toString(), true);
    if (deviceRefusal) {
      logger.warn(`Email-code login refused (${deviceRefusal.body.code}) for ${maskPhone(phone)}`);
      return res.status(deviceRefusal.status).json(deviceRefusal.body);
    }

    return await issueSession(req, res, user, 'email_otp');
  } catch (error: any) {
    logger.error(`Email-code login error for ${maskPhone(phone)}: ${error.message}`);
    return res.status(500).json({ success: false, message: 'An error occurred during login. Please try again.' });
  }
};

// Get current user (me)
export const getCurrentUser = async (req: Request, res: Response) => {
  try {
    // User is already attached to req by the auth middleware. effectivePermissions merges the
    // role's and the user's departments' permissions, which is what the API enforces.
    const user = req.user;
    const effectivePermissions = Array.from(await getEffectivePermissions(user));

    res.status(200).json({
      success: true,
      user: { ...(user as any).toObject(), effectivePermissions },
    });
  } catch (error: any) {
    logger.error(`Get current user error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error retrieving user information',
    });
  }
};

// Check authentication status
export const checkAuth = async (req: Request, res: Response) => {
  try {
    // User is already attached to req by the auth middleware
    const user = req.user;

    res.status(200).json({
      success: true,
      authenticated: true,
      user,
    });
  } catch (error: any) {
    logger.error(`Check auth error: ${error.message}`);
    res.status(500).json({
      success: false,
      authenticated: false,
      message: error.message || 'Error checking authentication',
    });
  }
};

// Logout user
export const logout = async (req: Request, res: Response) => {
  try {
    // Delete the session from database. Cookie values can be parsed into objects
    // (cookie-parser "j:" values), so only plain strings are used.
    const bearer = req.headers.authorization?.split(' ')[1];
    const tokenInput = bearer || req.cookies?.token;
    const token = typeof tokenInput === 'string' ? tokenInput : undefined;
    const refreshToken = typeof req.cookies?.refreshToken === 'string' ? req.cookies.refreshToken : undefined;

    if (token || refreshToken) {
      const UserSession = (await import('../models/UserSession')).default;

      if (refreshToken) {
        const refreshTokenHash = UserSession.hashToken(refreshToken);
        // A tab still holding the token replaced by a rotation moments ago must log out too.
        await UserSession.deleteOne({
          $or: [
            { refreshTokenHash },
            {
              previousRefreshTokenHash: refreshTokenHash,
              refreshRotatedAt: { $gt: new Date(Date.now() - REFRESH_ROTATION_GRACE_MS) }
            }
          ]
        });
        logger.info('Session deleted from database');
      } else if (token) {
        const tokenHash = UserSession.hashToken(token);
        await UserSession.deleteOne({ tokenHash });
        logger.info('Session deleted from database');
      }
    }

    // Clear both cookies
    res.cookie('token', 'none', {
      expires: new Date(Date.now() + 10 * 1000),
      httpOnly: true,
    });

    res.cookie('refreshToken', 'none', {
      expires: new Date(Date.now() + 10 * 1000),
      httpOnly: true,
    });

    logger.info('User logged out');

    // Log logout activity
    if (req.user) {
      const { logActivity } = await import('../utils/activityLogger');
      await logActivity({
        userId: req.user._id.toString(),
        userName: req.user.name,
        action: 'logout',
        resource: 'User Session',
        resourceType: 'auth',
        details: `User ${req.user.name} logged out`,
        metadata: {
          email: req.user.email,
          logoutTime: new Date().toISOString()
        },
        category: 'security',
        severity: 'low',
        ipAddress: req.ip || req.socket.remoteAddress || 'unknown'
      });

      // Emit real-time activity
      const { RealTimeEmitter } = await import('../utils/realTimeEmitter');
      await RealTimeEmitter.emitActivityLog({
        type: 'auth',
        message: `${req.user.name} logged out`,
        user: req.user.name,
        userId: req.user._id.toString(),
        metadata: { email: req.user.email }
      });
    }

    res.status(200).json({
      success: true,
      message: 'Logged out successfully',
    });
  } catch (error: any) {
    logger.error(`Logout error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error during logout',
    });
  }
};

// Change password
export const changePassword = async (req: Request, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const userId = (req.user as any)?._id;

    if (hasNonString(currentPassword, newPassword)) {
      return res.status(400).json(INVALID_INPUT);
    }

    if (!currentPassword || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please provide current and new password'
      });
    }

    const policy = await getPolicy();
    const strength = validatePasswordAgainstPolicy(newPassword, policy);
    if (!strength.valid) {
      return res.status(400).json({
        success: false,
        message: strength.message
      });
    }

    const user = await User.findById(userId).select('+password +passwordHistory');
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
      // 400, not 401: the session is valid, and clients sign the user out on a 401.
      return res.status(400).json({
        success: false,
        code: 'WRONG_PASSWORD',
        message: 'Current password is incorrect'
      });
    }

    if (await isPasswordReused(user, newPassword, policy)) {
      return res.status(400).json({
        success: false,
        message: `Choose a password you have not used in your last ${policy.passwordHistoryCount} passwords`
      });
    }

    recordPasswordInHistory(user, policy);
    user.password = newPassword;
    user.passwordChangedAt = new Date();
    await user.save();

    logger.info(`Password changed for user: ${user.email}`);

    res.status(200).json({
      success: true,
      message: 'Password changed successfully'
    });
  } catch (error: any) {
    logger.error(`Change password error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error changing password'
    });
  }
};

// Refresh access token using refresh token
export const refreshAccessToken = async (req: Request, res: Response) => {
  try {
    // Web sends the refresh token as an httpOnly cookie; native clients hold a
    // Bearer token and have no cookie jar, so they send it in the body instead.
    // It is still verified, type-checked, and matched to an active session below.
    const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;

    if (!refreshToken) {
      return res.status(401).json({
        success: false,
        message: 'Refresh token not provided',
        code: 'NO_REFRESH_TOKEN'
      });
    }

    if (typeof refreshToken !== 'string') {
      return res.status(400).json(INVALID_INPUT);
    }

    // Verify refresh token
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      return res.status(500).json({
        success: false,
        message: 'Server configuration error'
      });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(refreshToken, jwtSecret);
    } catch (error: any) {
      if (error.name === 'TokenExpiredError') {
        return res.status(401).json({
          success: false,
          message: 'Refresh token expired - please login again',
          code: 'REFRESH_TOKEN_EXPIRED'
        });
      }
      return res.status(401).json({
        success: false,
        message: 'Invalid refresh token',
        code: 'INVALID_REFRESH_TOKEN'
      });
    }

    // Ensure it's a refresh token
    if (decoded.type !== 'refresh') {
      return res.status(401).json({
        success: false,
        message: 'Invalid token type',
        code: 'INVALID_TOKEN_TYPE'
      });
    }

    // Check if session exists and is valid. The refresh token replaced by the last
    // rotation is still accepted within the grace period.
    const UserSession = (await import('../models/UserSession')).default;
    const refreshTokenHash = UserSession.hashToken(refreshToken);
    const now = new Date();
    const graceStart = new Date(now.getTime() - REFRESH_ROTATION_GRACE_MS);
    const session = await UserSession.findOne({
      isActive: true,
      expiresAt: { $gt: now },
      $or: [
        { refreshTokenHash },
        { previousRefreshTokenHash: refreshTokenHash, refreshRotatedAt: { $gt: graceStart } }
      ]
    });

    if (!session || session.user.toString() !== String(decoded.id)) {
      return res.status(401).json({
        success: false,
        message: 'Session expired or invalid. Please login again.',
        code: 'SESSION_INVALID'
      });
    }

    // Find user
    const user = await User.findById(decoded.id).populate('role').select('-password');
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'User not found'
      });
    }

    // Check user status
    const userStatus = user.status || 'active';
    if (userStatus !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Account is not active',
        code: 'ACCOUNT_NOT_ACTIVE'
      });
    }

    // The Ray Site app names its phone; a phone other than the bound one is signed out.
    if (await isOtherDevice(req, user._id.toString())) {
      await UserSession.deleteOne({ _id: session._id });
      logger.warn(`Refresh refused for user ${user._id}: request came from a phone other than the bound one`);
      return res.status(401).json({
        success: false,
        message: 'Your account is locked to another phone. Please sign in again.',
        code: 'DEVICE_LOCKED'
      });
    }

    const nodeEnv = process.env.NODE_ENV;
    if (!nodeEnv) {
      return res.status(500).json({
        success: false,
        message: 'Server configuration error'
      });
    }

    // Generate new access token
    const newAccessToken = user.generateAuthToken();
    const newTokenHash = UserSession.hashToken(newAccessToken);

    // Browsers (requests carrying an Origin header) get a rotated refresh token
    // through the httpOnly cookie. Native clients keep theirs: the Ray Site app reads
    // only `token` from this response and would be signed out by a rotation.
    // A token accepted under the grace period is not rotated again.
    let rotatedRefreshToken: string | null = null;
    if (req.headers.origin && session.refreshTokenHash === refreshTokenHash) {
      const candidate = user.generateRefreshToken();
      // Conditional on the presented hash, so two concurrent refreshes cannot both rotate.
      const rotated = await UserSession.findOneAndUpdate(
        { _id: session._id, refreshTokenHash },
        {
          $set: {
            refreshTokenHash: UserSession.hashToken(candidate),
            previousRefreshTokenHash: refreshTokenHash,
            refreshRotatedAt: now,
            tokenHash: newTokenHash,
            lastActive: now
          }
        }
      );
      if (rotated) {
        rotatedRefreshToken = candidate;
      } else {
        // A concurrent refresh rotated first; this token is now the previous one.
        const withinGrace = await UserSession.exists({
          _id: session._id,
          previousRefreshTokenHash: refreshTokenHash,
          refreshRotatedAt: { $gt: graceStart }
        });
        if (!withinGrace) {
          return res.status(401).json({
            success: false,
            message: 'Session expired or invalid. Please login again.',
            code: 'SESSION_INVALID'
          });
        }
      }
    }

    if (!rotatedRefreshToken) {
      // Update session with new access token hash
      await UserSession.updateOne(
        { _id: session._id },
        {
          tokenHash: newTokenHash,
          lastActive: now
        }
      );
    }

    // Set new access token cookie
    res.cookie('token', newAccessToken, {
      httpOnly: true,
      secure: nodeEnv === 'production',
      sameSite: nodeEnv === 'production' ? 'strict' : 'lax',
      maxAge: 15 * 60 * 1000, // 15 minutes
      path: '/'
    });

    if (rotatedRefreshToken) {
      // Expires with the session; rotation never extends it.
      res.cookie('refreshToken', rotatedRefreshToken, {
        httpOnly: true,
        secure: nodeEnv === 'production',
        sameSite: nodeEnv === 'production' ? 'strict' : 'lax',
        maxAge: Math.max(0, session.expiresAt.getTime() - now.getTime()),
        path: '/'
      });
    }

    logger.info(`Access token refreshed for user: ${user.email}${rotatedRefreshToken ? ' (refresh token rotated)' : ''}`);

    return res.status(200).json({
      success: true,
      message: 'Token refreshed successfully',
      token: newAccessToken
    });
  } catch (error: any) {
    logger.error(`Refresh token error: ${error.message}`);
    return res.status(500).json({
      success: false,
      message: 'Error refreshing token'
    });
  }
};

// Get current user's sessions
export const getMySessions = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;

    const UserSession = (await import('../models/UserSession')).default;
    const sessions = await UserSession.find({
      user: userId,
      isActive: true,
      expiresAt: { $gt: new Date() }
    }).sort({ lastActive: -1 }).select('-tokenHash -refreshTokenHash');

    // Get current session
    const refreshToken = req.cookies?.refreshToken;
    let currentSessionId = null;
    if (typeof refreshToken === 'string' && refreshToken) {
      const refreshTokenHash = UserSession.hashToken(refreshToken);
      const currentSession = await UserSession.findOne({ refreshTokenHash });
      currentSessionId = currentSession?.sessionId;
    }

    const sessionsWithCurrent = sessions.map(session => ({
      ...session.toObject(),
      isCurrent: session.sessionId === currentSessionId
    }));

    res.status(200).json({
      success: true,
      sessions: sessionsWithCurrent
    });
  } catch (error: any) {
    logger.error(`Get my sessions error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error retrieving sessions'
    });
  }
};

// Revoke a specific session (user's own)
export const revokeMySession = async (req: Request, res: Response) => {
  try {
    const userId = (req.user as any)?._id;
    const { sessionId } = req.params;

    const UserSession = (await import('../models/UserSession')).default;
    const session = await UserSession.findOne({
      sessionId,
      user: userId
    });

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found'
      });
    }

    await UserSession.deleteOne({ _id: session._id });

    logger.info(`Session ${sessionId} revoked by user ${userId}`);

    res.status(200).json({
      success: true,
      message: 'Session revoked successfully'
    });
  } catch (error: any) {
    logger.error(`Revoke my session error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error revoking session'
    });
  }
};

// Admin: Get all sessions for any user
export const getUserSessions = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }

    const UserSession = (await import('../models/UserSession')).default;
    const sessions = await UserSession.find({
      user: userId,
      isActive: true,
      expiresAt: { $gt: new Date() }
    }).sort({ lastActive: -1 }).select('-tokenHash -refreshTokenHash').populate('user', 'name email');

    res.status(200).json({
      success: true,
      sessions
    });
  } catch (error: any) {
    logger.error(`Get user sessions error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error retrieving user sessions'
    });
  }
};

// Admin: Revoke a specific session for any user
export const revokeUserSession = async (req: Request, res: Response) => {
  try {
    const { sessionId } = req.params;

    const UserSession = (await import('../models/UserSession')).default;
    const session = await UserSession.findOne({ sessionId });

    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found'
      });
    }

    await UserSession.deleteOne({ _id: session._id });

    logger.info(`Session ${sessionId} revoked by admin ${(req.user as any)?.name}`);

    // Log activity
    const { logActivity } = await import('../utils/activityLogger');
    await logActivity({
      userId: (req.user as any)?._id.toString(),
      userName: (req.user as any)?.name,
      action: 'revoke_session',
      resource: 'User Session',
      resourceType: 'auth',
      details: `Admin revoked session ${sessionId}`,
      metadata: {
        sessionId,
        targetUserId: session.user.toString()
      },
      category: 'security',
      severity: 'medium',
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown'
    });

    res.status(200).json({
      success: true,
      message: 'Session revoked successfully'
    });
  } catch (error: any) {
    logger.error(`Revoke user session error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error revoking session'
    });
  }
};

// Admin: Revoke all sessions for a user
export const revokeAllUserSessions = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ success: false, message: 'Invalid user ID' });
    }

    const UserSession = (await import('../models/UserSession')).default;
    const result = await UserSession.deleteMany({ user: userId });

    logger.info(`All sessions revoked for user ${userId} by admin ${(req.user as any)?.name}`);

    // Log activity
    const { logActivity } = await import('../utils/activityLogger');
    await logActivity({
      userId: (req.user as any)?._id.toString(),
      userName: (req.user as any)?.name,
      action: 'revoke_all_sessions',
      resource: 'User Session',
      resourceType: 'auth',
      details: `Admin revoked all sessions for user ${userId}`,
      metadata: {
        targetUserId: userId,
        sessionsRevoked: result.deletedCount
      },
      category: 'security',
      severity: 'high',
      ipAddress: req.ip || req.socket.remoteAddress || 'unknown'
    });

    res.status(200).json({
      success: true,
      message: `${result.deletedCount} session(s) revoked successfully`,
      count: result.deletedCount
    });
  } catch (error: any) {
    logger.error(`Revoke all user sessions error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error revoking sessions'
    });
  }
};

// Admin: Get all active sessions across all users
export const getAllActiveSessions = async (req: Request, res: Response) => {
  try {
    const UserSession = (await import('../models/UserSession')).default;
    const sessions = await UserSession.find({
      isActive: true,
      expiresAt: { $gt: new Date() }
    }).sort({ lastActive: -1 }).select('-tokenHash -refreshTokenHash').populate('user', 'name email role');

    res.status(200).json({
      success: true,
      sessions,
      count: sessions.length
    });
  } catch (error: any) {
    logger.error(`Get all active sessions error: ${error.message}`);
    res.status(500).json({
      success: false,
      message: error.message || 'Error retrieving sessions'
    });
  }
};