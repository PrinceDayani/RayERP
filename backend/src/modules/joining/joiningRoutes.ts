import { Request, Router } from 'express';
import rateLimit from 'express-rate-limit';
import { protect } from '../../middleware/auth.middleware';
import {
  claimEmployee,
  decideClaim,
  listClaims,
  requireJoiningEnabled,
  requireJoinToken,
  resetDevice,
  resetUserDevice,
  searchPeople,
  setDeviceLockExemption,
  startJoin
} from './joinController';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const skipInDevelopment = () => process.env.NODE_ENV === 'development';
const bodyText = (req: Request, key: string) => {
  const value = req.body?.[key];
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
};

const startLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: 10,
  message: { success: false, message: 'Too many joining sign-in attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevelopment,
  keyGenerator: req => `join:start:${req.ip || 'unknown'}:${bodyText(req, 'email')}`
});

const peopleLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: 60,
  message: { success: false, message: 'Too many searches. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevelopment
});

// Per address and name, so a crew joining together on one connection is not blocked.
const claimLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: 10,
  message: { success: false, message: 'Too many joining requests. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevelopment,
  keyGenerator: req => `join:claim:${req.ip || 'unknown'}:${bodyText(req, 'employeeId')}`
});

export const joinRoutes = Router();

// The starter's steps close when joining is off; reviewers can still decide requests already sent.
// Sign in with the shared joining login; returns a 30-minute join token (not a session)
joinRoutes.post('/start', requireJoiningEnabled, startLimiter, startJoin);
// Unclaimed active staff whose name matches q (3+ letters); join token required
joinRoutes.get('/people', requireJoiningEnabled, peopleLimiter, requireJoinToken, searchPeople);
// Claim a name with the starter's own email, password and phone; waits for their reviewer's approval
joinRoutes.post('/claim', requireJoiningEnabled, requireJoinToken, claimLimiter, claimEmployee);
// Pending joining requests from people in the caller's reporting scope (all for admins)
joinRoutes.get('/claims', protect, listClaims);
// Approve (activates the account and binds the phone) or reject (frees the name again) a joining request
joinRoutes.post('/claims/:userId/decide', protect, decideClaim);

export const deviceRoutes = Router();

// Clear an employee's phone lock so they can sign in on a new phone (their reviewer or an admin)
deviceRoutes.post('/:employeeId/reset', protect, resetDevice);
// The same for any account, with or without an Employee record (Root); admins may clear their own
deviceRoutes.post('/users/:userId/reset', protect, resetUserDevice);
// Let one non-administrator account sign in from any phone, or lock it again (admins only)
deviceRoutes.put('/users/:userId/exemption', protect, setDeviceLockExemption);
