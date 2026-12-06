import express from 'express';
import * as interestController from '../controllers/interestCalculationController';
import { protect } from '../middleware/auth.middleware';
import { requireFinanceAccess } from '../middleware/financePermission.middleware';

const router = express.Router();

router.use(protect);

router.post('/', requireFinanceAccess('journal.create'), interestController.createCalculation);
router.get('/', requireFinanceAccess('ledger.view'), interestController.getCalculations);
router.get('/summary', requireFinanceAccess('ledger.view'), interestController.getSummary);
router.get('/accruals', requireFinanceAccess('ledger.view'), interestController.getAccruals);
router.get('/overdue', requireFinanceAccess('ledger.view'), interestController.getOverdueCalculations);
router.get('/:id', requireFinanceAccess('ledger.view'), interestController.getCalculationById);
router.delete('/:id', requireFinanceAccess('journal.delete'), interestController.deleteCalculation);

router.post('/:id/post', requireFinanceAccess('journal.post'), interestController.postCalculation);
router.put('/:id/emi-status', requireFinanceAccess('journal.edit'), interestController.updateEMIStatus);

router.post('/schedule', requireFinanceAccess('journal.post'), interestController.scheduleAutoCalculation);
router.post('/run-scheduled', requireFinanceAccess('journal.post'), interestController.runScheduledCalculations);

export default router;
