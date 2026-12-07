import express, { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { register, login, verifyTwoFactorLogin, loginWithPhone, requestEmailOtp, verifyEmailOtp, getCurrentUser, logout, checkInitialSetup, initialSetup, publicSignup, checkAuth, changePassword, refreshAccessToken, getMySessions, revokeMySession, getUserSessions, revokeUserSession, revokeAllUserSessions, getAllActiveSessions } from '../controllers/authController';
import { listPendingUsers, approveUser, rejectUser } from '../controllers/userApprovalController';
import { protect, requireAdminOrRoot } from '../middleware/auth.middleware';
import { authorizeMinLevel } from '../middleware/role.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { updateUserRole, getAllUsers } from '../controllers/userController';
import { validateCsrfToken } from '../middleware/csrf.middleware';
import { normalizePhone } from '../utils/phone';
import {
  getTwoFactorStatus,
  setupTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  regenerateRecoveryCodes
} from '../controllers/twoFactorController';

const router = express.Router();

// Phone number carried by an unverified Firebase ID token. Used only to pick a rate-limit bucket; the
// token itself is verified by the login handler.
const tokenPhone = (idToken: unknown): string | null => {
  if (typeof idToken !== 'string' || idToken.length > 8192) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString('utf8'));
    return normalizePhone(payload?.phone_number);
  } catch {
    return null;
  }
};

// Whose sign-in an attempt is for: the normalised email or phone number in the body (or in a phone
// sign-in token), else the client address. A whole site crew often shares one carrier or Wi-Fi IP,
// so per-account keys keep one person's retries from locking out the rest.
const signInKey = (req: Request): string => {
  const email = req.body?.email;
  if (typeof email === 'string' && email.trim()) return `auth:email:${email.trim().toLowerCase()}`;
  const phone = normalizePhone(req.body?.phone) ?? tokenPhone(req.body?.idToken);
  if (phone) return `auth:phone:${phone}`;
  return `auth:ip:${req.ip || 'unknown'}`;
};

const authLimiter = rateLimit({
  windowMs: 10 * 1000, // 10 seconds
  max: 5, // 5 attempts per 10 seconds per account
  message: { 
    success: false,
    message: 'Too many authentication attempts. Please try again in 10 seconds.' 
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => {
    // Skip rate limiting in development for easier testing
    return process.env.NODE_ENV === 'development';
  },
  keyGenerator: signInKey,
});

// Account keys come from the request body, so one address could spread guesses over many accounts;
// this ceiling per address is high enough for a crew signing in together on one connection.
const signInAddressLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 100,
  message: {
    success: false,
    message: 'Too many sign-in attempts from this network. Please try again in a minute.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'development',
});

// Each call can send an email: capped per phone number on top of the per-phone limits in the
// controller, and per address so one client cannot request codes for many numbers.
const emailOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: {
    success: false,
    message: 'Too many code requests. Please try again in 15 minutes.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'development',
  keyGenerator: signInKey,
});

const emailOtpAddressLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  message: {
    success: false,
    message: 'Too many code requests from this network. Please try again in 15 minutes.'
  },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'development',
});

// Phone sign-in (SMS code and emailed code) is off unless PHONE_LOGIN_ENABLED is 'true'; staff sign in
// with their email and password.
const requirePhoneLogin = (req: Request, res: Response, next: NextFunction) => {
  if (process.env.PHONE_LOGIN_ENABLED === 'true') return next();
  return res.status(503).json({
    success: false,
    code: 'PHONE_LOGIN_DISABLED',
    message: 'Phone sign-in is turned off. Sign in with your email and password.'
  });
};

const generalLimiter = rateLimit({
  windowMs: 10 * 1000, // 10 seconds
  max: 50, // 50 requests per 10 seconds
  message: { 
    success: false,
    message: 'Too many requests. Please try again in 10 seconds.' 
  },
  standardHeaders: true,
  legacyHeaders: false,
});

router.post('/login', signInAddressLimiter, authLimiter, login);
// Second login step for accounts with two-factor enabled.
router.post('/2fa/verify', signInAddressLimiter, authLimiter, verifyTwoFactorLogin);
// Sign in with a phone number verified by Firebase Phone Auth (SMS OTP)
router.post('/login/phone', requirePhoneLogin, signInAddressLimiter, authLimiter, loginWithPhone);
// Email a login code to the account that owns a phone number (SMS fallback)
router.post('/otp/email/request', requirePhoneLogin, emailOtpAddressLimiter, emailOtpLimiter, requestEmailOtp);
// Sign in with the emailed login code
router.post('/otp/email/verify', requirePhoneLogin, signInAddressLimiter, authLimiter, verifyEmailOtp);
router.post('/logout', generalLimiter, logout);
router.post('/refresh', generalLimiter, refreshAccessToken);

// Protected routes
router.get('/me', protect, getCurrentUser);
router.get('/check', protect, checkAuth);

// Session management - User's own sessions
router.get('/sessions/my', protect, generalLimiter, getMySessions);
router.delete('/sessions/my/:sessionId', protect, generalLimiter, revokeMySession);

// Session management - Admin only
router.get('/sessions/all', protect, requireAdminOrRoot, generalLimiter, getAllActiveSessions);
router.get('/sessions/user/:userId', protect, requireAdminOrRoot, generalLimiter, getUserSessions);
router.delete('/sessions/:sessionId', protect, requireAdminOrRoot, generalLimiter, revokeUserSession);
router.delete('/sessions/user/:userId/all', protect, requireAdminOrRoot, generalLimiter, revokeAllUserSessions);

// Create a user on behalf of a signed-in user who holds users.create
router.post('/register', protect, authLimiter, requirePermission('users.create'), register);

// Public self-registration; account is created inert and awaits Admin/Root approval
router.post('/signup', authLimiter, publicSignup);

// Approval queue for self-registered accounts
router.get('/pending-users', protect, requireAdminOrRoot, generalLimiter, listPendingUsers);
router.post('/pending-users/:id/approve', protect, requireAdminOrRoot, generalLimiter, approveUser);
router.post('/pending-users/:id/reject', protect, requireAdminOrRoot, generalLimiter, rejectUser);

router.get('/users', protect, authorizeMinLevel(80), getAllUsers);
router.patch('/users/:id/role', protect, authorizeMinLevel(90), updateUserRole);
router.put('/users/:id/role', protect, authorizeMinLevel(90), updateUserRole);

// Bootstrap of the first Root user only; refuses once any user exists
router.post('/initial-setup', authLimiter, initialSetup);
router.get('/initial-setup', generalLimiter, checkInitialSetup);

router.put('/change-password', protect, generalLimiter, validateCsrfToken, changePassword);

// Two-factor enrolment management for the signed-in user.
router.get('/2fa/status', protect, generalLimiter, getTwoFactorStatus);
router.post('/2fa/setup', protect, authLimiter, validateCsrfToken, setupTwoFactor);
router.post('/2fa/enable', protect, authLimiter, validateCsrfToken, enableTwoFactor);
router.post('/2fa/disable', protect, authLimiter, validateCsrfToken, disableTwoFactor);
router.post('/2fa/recovery-codes', protect, authLimiter, validateCsrfToken, regenerateRecoveryCodes);

export default router;