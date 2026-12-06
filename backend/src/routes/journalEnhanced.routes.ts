import express from 'express';
import * as journalEnhanced from '../controllers/journalEnhancedController';
import { protect } from '../middleware/auth.middleware';
import { requireFinanceAccess } from '../middleware/financePermission.middleware';

const router = express.Router();

router.use(protect);

// Recurring Entries
router.post('/recurring/generate', requireFinanceAccess('journal.create'), journalEnhanced.generateRecurringEntries);

// Reversing Entries
router.post('/:id/reverse', requireFinanceAccess('journal.post'), journalEnhanced.createReversingEntry);

// Templates
router.post('/from-template/:templateId', requireFinanceAccess('journal.create'), journalEnhanced.createFromTemplate);

// Batch Import (always creates drafts)
router.post('/batch-import', requireFinanceAccess('journal.create'), journalEnhanced.batchImport);

// Allocation Rules
router.post('/allocate/:ruleId', requireFinanceAccess('journal.create'), journalEnhanced.applyAllocationRule);

// Approval Workflow; the creator cannot approve their own entry (Root excepted)
router.post('/:id/approve', requireFinanceAccess('journal.approve'), journalEnhanced.approveEntry);

// Bulk Operations
router.post('/bulk-post', requireFinanceAccess('journal.post'), journalEnhanced.bulkPost);

// Budget Impact
router.post('/budget-impact', requireFinanceAccess('journal.view'), journalEnhanced.getBudgetImpact);

// Smart Suggestions
router.get('/suggestions/accounts', requireFinanceAccess('journal.view'), journalEnhanced.getAccountSuggestions);

// Attachments
router.post('/:id/attachments', requireFinanceAccess('journal.edit'), journalEnhanced.addAttachment);

// Copy Entry
router.post('/:id/copy', requireFinanceAccess('journal.create'), journalEnhanced.copyEntry);

export default router;
