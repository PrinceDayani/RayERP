import express from 'express';
import {
  getDepartmentBudgets,
  getDepartmentBudgetById,
  createDepartmentBudget,
  updateDepartmentBudget,
  deleteDepartmentBudget,
  approveBudget,
  recordExpense,
  getBudgetSummary
} from '../controllers/departmentBudgetController';
import { protect } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/budgetAuth';

const router = express.Router();

router.use(protect);

router.get('/', requirePermission('budgets.view'), getDepartmentBudgets);
router.get('/:id', requirePermission('budgets.view'), getDepartmentBudgetById);
router.get('/department/:departmentId/summary', requirePermission('budgets.view'), getBudgetSummary);
router.post('/', requirePermission('budgets.create'), createDepartmentBudget);
router.put('/:id', requirePermission('budgets.edit'), updateDepartmentBudget);
router.put('/:id/approve', requirePermission('budgets.approve'), approveBudget);
router.put('/:id/expense', requirePermission('budgets.track'), recordExpense);
router.delete('/:id', requirePermission('budgets.delete'), deleteDepartmentBudget);

export default router;
