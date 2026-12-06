import express from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { requireFinanceAccess } from '../middleware/financePermission.middleware';
import { accountValidation, validate } from '../middleware/validation.middleware';
import {
  createAccount,
  getAccounts,
  getAccountById,
  updateAccount,
  deleteAccount,
  duplicateAccount,
  getAccountTypes,
  createAccountType,
  updateAccountType,
  deleteAccountType,
  bulkCreateAccounts
} from '../controllers/accountController';

const router = express.Router();

router.use(authenticateToken);

router.post('/', requireFinanceAccess('accounts.create'), createAccount);
router.post('/bulk', requireFinanceAccess('accounts.create'), bulkCreateAccounts);
router.post('/:id/duplicate', requireFinanceAccess('accounts.create'), duplicateAccount);
router.get('/', requireFinanceAccess('accounts.view'), getAccounts);
router.get('/types', requireFinanceAccess('accounts.view'), getAccountTypes);
router.post('/types', requireFinanceAccess('accounts.create'), createAccountType);
router.put('/types/:id', requireFinanceAccess('accounts.edit'), updateAccountType);
router.delete('/types/:id', requireFinanceAccess('accounts.delete'), deleteAccountType);
router.get('/project/:projectId', requireFinanceAccess('accounts.view'), getAccounts);
router.get('/:id', requireFinanceAccess('accounts.view'), getAccountById);
router.put('/:id', requireFinanceAccess('accounts.edit'), updateAccount);
router.delete('/:id', requireFinanceAccess('accounts.delete'), deleteAccount);

export default router;