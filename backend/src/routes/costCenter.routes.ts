import express from 'express';
import * as costCenterController from '../controllers/costCenterController';
import { protect } from '../middleware/auth.middleware';
import { requireFinanceAccess } from '../middleware/financePermission.middleware';

const router = express.Router();

router.use(protect);

router.post('/', requireFinanceAccess('accounts.create'), costCenterController.createCostCenter);
router.get('/', requireFinanceAccess('accounts.view'), costCenterController.getCostCenters);
router.get('/:id', requireFinanceAccess('accounts.view'), costCenterController.getCostCenterById);
router.put('/:id', requireFinanceAccess('accounts.edit'), costCenterController.updateCostCenter);
router.delete('/:id', requireFinanceAccess('accounts.delete'), costCenterController.deleteCostCenter);

router.post('/allocate', requireFinanceAccess('journal.create'), costCenterController.allocateCosts);
router.post('/transfer', requireFinanceAccess('journal.create'), costCenterController.transferCosts);
router.get('/reports/profitability', requireFinanceAccess('accounts.view'), costCenterController.getProfitabilityReport);
router.get('/reports/variance', requireFinanceAccess('accounts.view'), costCenterController.getVarianceAnalysis);

router.post('/bulk-import', requireFinanceAccess('accounts.create'), costCenterController.bulkImport);
router.get('/export/csv', requireFinanceAccess('accounts.view'), costCenterController.exportCostCenters);

export default router;
