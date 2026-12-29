import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { protect } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import {
  cancelMyDeletion,
  completeDeletion,
  getMyDeletionRequest,
  listDeletionRequests,
  requestMyDeletion
} from './accountDeletionController';

// Per account, after protect: the request checks a password, so guesses are limited.
const requestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many attempts. Please try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'development',
  keyGenerator: req => `account-deletion:${req.user!._id}`
});

const router = Router();

// The caller's own open request, or requestedAt: null
router.get('/me', protect, getMyDeletionRequest);
// Ask for the caller's account to be deleted; needs their password
router.post('/me', protect, requestLimiter, requestMyDeletion);
// Withdraw the caller's request
router.delete('/me', protect, cancelMyDeletion);
// Open requests, oldest first (users.delete)
router.get('/', protect, requirePermission('users.delete'), listDeletionRequests);
// Carry a request out: erases sign-in details and phone link, ends sessions, disables the account
router.post('/:userId/complete', protect, requirePermission('users.delete'), completeDeletion);

export default router;
