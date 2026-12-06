import express from 'express';
import rateLimit from 'express-rate-limit';
import { register, login, verifyTwoFactorLogin, loginWithPhone, requestEmailOtp, verifyEmailOtp, getCurrentUser, logout, checkInitialSetup, initialSetup, publicSignup, checkAuth, changePassword, refreshAccessToken, getMySessions, revokeMySession, getUserSessions, revokeUserSession, revokeAllUserSessions, getAllActiveSessions } from '../controllers/authController';
import { listPendingUsers, approveUser, rejectUser } from '../controllers/userApprovalController';
import { protect, requireAdminOrRoot } from '../middleware/auth.middleware';
import { authorizeMinLevel } from '../middleware/role.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import { updateUserRole, getAllUsers } from '../controllers/userController';
import { validateCsrfToken } from '../middleware/csrf.middleware';
import {
  getTwoFactorStatus,
  setupTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  regenerateRecoveryCodes
} from '../controllers/twoFactorController';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 10 * 1000, // 10 seconds
  max: 5, // 5 attempts per 10 seconds per user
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
  keyGenerator: (req) => {
    // Use email from request body for login attempts, fallback to IP
    const email = req.body?.email;
    if (email && typeof email === 'string') {
      return `auth:${email}`;
    }
    return `auth:${req.ip || 'unknown'}`;
  },
});

// Each call can send an email, so cap it per IP on top of the per-phone limits in the controller.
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
});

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

router.post('/login', authLimiter, login);
// Second login step for accounts with two-factor enabled.
router.post('/2fa/verify', authLimiter, verifyTwoFactorLogin);
// Sign in with a phone number verified by Firebase Phone Auth (SMS OTP)
router.post('/login/phone', authLimiter, loginWithPhone);
// Email a login code to the account that owns a phone number (SMS fallback)
router.post('/otp/email/request', emailOtpLimiter, requestEmailOtp);
// Sign in with the emailed login code
router.post('/otp/email/verify', authLimiter, verifyEmailOtp);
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