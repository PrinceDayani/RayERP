import express from 'express';
import {
  createVoucher,
  getVouchers,
  getVoucherById,
  updateVoucher,
  postVoucher,
  cancelVoucher,
  deleteVoucher,
  getVoucherStats
} from '../controllers/voucherController';
import { financeWriteRateLimiter, financePostRateLimiter } from '../middleware/financeRateLimit.middleware';
import { cacheMiddleware } from '../middleware/cache.middleware';
import { voucherValidation, validate } from '../middleware/validation.middleware';
import { protect } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';

const router = express.Router();

router.use(protect);

router.post('/', requirePermission('journal.create'), financeWriteRateLimiter, voucherValidation, validate, createVoucher);
router.get('/', requirePermission('journal.view'), cacheMiddleware(60), getVouchers);
router.get('/stats', requirePermission('journal.view'), cacheMiddleware(120), getVoucherStats);
router.get('/:id', requirePermission('journal.view'), getVoucherById);
router.put('/:id', requirePermission('journal.edit'), financeWriteRateLimiter, voucherValidation, validate, updateVoucher);
// Posting approves the voucher: the creator cannot post their own (Root excepted)
router.post('/:id/post', requirePermission('journal.post'), financePostRateLimiter, postVoucher);
// Cancelling a posted voucher reverses its balances, so it needs the posting permission
router.post('/:id/cancel', requirePermission('journal.post'), financeWriteRateLimiter, cancelVoucher);
router.delete('/:id', requirePermission('journal.delete'), financeWriteRateLimiter, deleteVoucher);

export default router;
