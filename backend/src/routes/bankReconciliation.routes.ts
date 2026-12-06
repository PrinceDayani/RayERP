import express from 'express';
import { uploadBankStatement, startReconciliation, completeReconciliation, getReconciliations, getBankStatements, bulkMatch, getOutstandingItems } from '../controllers/bankReconciliationController';
import { protect } from '../middleware/auth.middleware';
import { requireFinanceAccess } from '../middleware/financePermission.middleware';

const router = express.Router();

router.use(protect);

router.post('/statements', requireFinanceAccess('accounts.edit'), uploadBankStatement);
router.get('/statements', requireFinanceAccess('ledger.view'), getBankStatements);
router.post('/statements/:statementId/reconcile', requireFinanceAccess('accounts.edit'), startReconciliation);
router.put('/reconciliations/:id/complete', requireFinanceAccess('accounts.edit'), completeReconciliation);
router.get('/reconciliations', requireFinanceAccess('ledger.view'), getReconciliations);
router.post('/reconciliations/bulk-match', requireFinanceAccess('accounts.edit'), bulkMatch);
router.get('/reconciliations/outstanding/:accountId', requireFinanceAccess('ledger.view'), getOutstandingItems);

export default router;
