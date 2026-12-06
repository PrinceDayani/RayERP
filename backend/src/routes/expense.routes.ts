import express from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import {
  createExpense,
  getExpenses,
  getExpenseById,
  approveExpense,
  getExpenseCategories
} from '../controllers/expenseController';

const router = express.Router();

router.use(authenticateToken);

// Create an expense (draft or submitted)
router.post('/', requirePermission('expenses.create'), createExpense);
// List expenses, paginated
router.get('/', requirePermission('expenses.view'), getExpenses);
// Distinct expense categories in use
router.get('/categories', requirePermission('expenses.view'), getExpenseCategories);
// Single expense
router.get('/:id', requirePermission('expenses.view'), getExpenseById);
// Approve or reject an expense; the creator cannot decide their own (Root excepted)
router.put('/:id/approve', requirePermission('expenses.approve'), approveExpense);

export default router;
