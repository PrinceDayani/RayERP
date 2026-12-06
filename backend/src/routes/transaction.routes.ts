import express from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import {
  createTransaction,
  getTransactions,
  getTransactionById,
  postTransaction
} from '../controllers/transactionController';

const router = express.Router();

router.use(authenticateToken);

router.post('/', requirePermission('journal.create'), createTransaction);
router.get('/', requirePermission('journal.view'), getTransactions);
router.get('/:id', requirePermission('journal.view'), getTransactionById);
// Posting moves account balances; the creator cannot post their own transaction (Root excepted)
router.put('/:id/post', requirePermission('journal.post'), postTransaction);

export default router;