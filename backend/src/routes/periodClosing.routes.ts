import express from 'express';
import { closePeriod, getClosedPeriods, lockPeriod, reopenPeriod } from '../controllers/periodClosingController';
import { protect, requireAdminOrRoot } from '../middleware/auth.middleware';

const router = express.Router();

router.use(protect);

// Closing, locking and reopening accounting periods is restricted to administrators
router.post('/close', requireAdminOrRoot, closePeriod);
router.get('/', getClosedPeriods);
router.put('/:id/lock', requireAdminOrRoot, lockPeriod);
router.put('/:id/reopen', requireAdminOrRoot, reopenPeriod);

export default router;
