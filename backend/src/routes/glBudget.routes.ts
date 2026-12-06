import express from 'express';
import * as glBudgetController from '../controllers/glBudgetController';
import { protect } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/budgetAuth';

const router = express.Router();

router.use(protect);

router.post('/', requirePermission('budgets.create'), glBudgetController.createBudget);
router.get('/', requirePermission('budgets.view'), glBudgetController.getBudgets);
router.get('/alerts', requirePermission('budgets.view'), glBudgetController.getAlerts);
router.get('/comparison', requirePermission('budgets.view'), glBudgetController.getComparison);
router.get('/:id', requirePermission('budgets.view'), glBudgetController.getBudgetById);
router.put('/:id', requirePermission('budgets.edit'), glBudgetController.updateBudget);
router.delete('/:id', requirePermission('budgets.delete'), glBudgetController.deleteBudget);

router.post('/:id/revise', requirePermission('budgets.edit'), glBudgetController.reviseBudget);
router.post('/:id/submit-approval', requirePermission('budgets.edit'), glBudgetController.submitForApproval);
router.post('/:id/approve', requirePermission('budgets.approve'), glBudgetController.approveBudget);
router.post('/:id/reject', requirePermission('budgets.approve'), glBudgetController.rejectBudget);
router.post('/:id/freeze', requirePermission('budgets.approve'), glBudgetController.freezeBudget);
router.put('/:id/actuals', requirePermission('budgets.track'), glBudgetController.updateActuals);

router.post('/from-template', requirePermission('budgets.create'), glBudgetController.createFromTemplate);
router.post('/copy-previous-year', requirePermission('budgets.create'), glBudgetController.copyFromPreviousYear);

export default router;
