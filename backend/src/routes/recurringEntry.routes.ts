import express from 'express';
import { createRecurringEntry, getRecurringEntries, updateRecurringEntry, deleteRecurringEntry, processRecurringEntries } from '../controllers/recurringEntryController';
import { protect } from '../middleware/auth.middleware';
import { validateRecurringEntry, validateSkipNext, validateVariables, validateApprovalConfig, validateBatchApprove } from '../middleware/validation.middleware';
import { logger } from '../utils/logger';
import { requireFinanceAccess, isSelfApproval } from '../middleware/financePermission.middleware';
import { isAdmin, isRoot } from '../utils/effectivePermissions';

const router = express.Router();

router.use(protect);

// Features without an implementation answer 501 instead of a made-up result.
const notImplemented = (feature: string) => (req: express.Request, res: express.Response) => {
  res.status(501).json({ success: false, code: 'NOT_IMPLEMENTED', message: `${feature} is not implemented` });
};

router.post('/', requireFinanceAccess('journal.create'), createRecurringEntry);
router.get('/', requireFinanceAccess('journal.view'), getRecurringEntries);
router.put('/:id', requireFinanceAccess('journal.edit'), updateRecurringEntry);
router.delete('/:id', requireFinanceAccess('journal.delete'), deleteRecurringEntry);
// Turns due schedules into draft journal entries now (the hourly job does the same)
router.post('/process', requireFinanceAccess('journal.create'), processRecurringEntries);

// Enterprise Features
router.post('/:id/skip-next', requireFinanceAccess('journal.edit'), validateSkipNext, async (req, res) => {
  const session = await require('mongoose').startSession();
  session.startTransaction();
  try {
    logger.info(`Skipping next occurrence for entry ${req.params.id}`);
    const entry = await require('../models/RecurringEntry').RecurringEntry.findById(req.params.id).session(session);
    if (!entry) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Entry not found' });
    }
    const nextDate = new Date(entry.nextRunDate);
    if (entry.frequency === 'monthly') nextDate.setMonth(nextDate.getMonth() + 1);
    else if (entry.frequency === 'quarterly') nextDate.setMonth(nextDate.getMonth() + 3);
    else if (entry.frequency === 'yearly') nextDate.setFullYear(nextDate.getFullYear() + 1);
    entry.nextRunDate = nextDate;
    entry.lastRunStatus = 'skipped';
    await entry.save({ session });
    await session.commitTransaction();
    logger.info(`Successfully skipped next occurrence for entry ${req.params.id}`);
    res.json({ success: true, message: 'Next occurrence skipped', nextRunDate: nextDate });
  } catch (error: any) {
    await session.abortTransaction();
    logger.error(`Failed to skip next occurrence for entry ${req.params.id}:`, error);
    res.status(500).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
});

router.get('/:id/history', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    // Generated entries carry reference REC-<schedule id>
    const JournalEntry = require('../models/JournalEntry').default;
    const entries = await JournalEntry.find({ reference: `REC-${String(req.params.id)}` }).sort({ entryDate: -1 }).limit(50);
    res.json({ success: true, data: entries });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/failed', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const RecurringEntry = require('../models/RecurringEntry').RecurringEntry;
    const failed = await RecurringEntry.find({ 'lastRunStatus': 'failed', isActive: true });
    res.json({ success: true, data: failed });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/:id/retry', requireFinanceAccess('journal.edit'), async (req, res) => {
  try {
    const entry = await require('../models/RecurringEntry').RecurringEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (entry.retryCount >= entry.maxRetries) return res.status(400).json({ success: false, message: 'Max retries exceeded' });
    // Due now, so the next hourly run (or POST /process) picks it up
    entry.retryCount += 1;
    entry.nextRunDate = new Date();
    await entry.save();
    res.json({ success: true, message: 'Retry scheduled for the next run', retryCount: entry.retryCount });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Smart Scheduling: the scheduler supports daily/weekly/monthly/quarterly/yearly only
router.post('/:id/custom-schedule', notImplemented('Custom cron schedules'));
router.post('/:id/holiday-calendar', notImplemented('Holiday-aware scheduling'));

// Dynamic Variables
router.post('/:id/variables', requireFinanceAccess('journal.edit'), validateVariables, async (req, res) => {
  try {
    const { entryIndex, formula, variables } = req.body;
    const entry = await require('../models/RecurringEntry').RecurringEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    entry.entries[entryIndex].formula = formula;
    entry.entries[entryIndex].variables = variables;
    await entry.save();
    res.json({ success: true, message: 'Variables configured' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/evaluate-formula', notImplemented('Recurring formula evaluation'));

// Approval Chains
router.post('/:id/approval-config', requireFinanceAccess('journal.edit'), validateApprovalConfig, async (req, res) => {
  try {
    const { approvalRequired, approvalThreshold, approvers, autoApprove } = req.body;
    const entry = await require('../models/RecurringEntry').RecurringEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    entry.approvalRequired = approvalRequired;
    entry.approvalThreshold = approvalThreshold;
    entry.approvers = approvers;
    entry.autoApprove = autoApprove;
    await entry.save();
    res.json({ success: true, message: 'Approval workflow configured' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.get('/pending-approvals', requireFinanceAccess('journal.approve'), async (req, res) => {
  try {
    const entries = await require('../models/RecurringEntry').RecurringEntry.find({ approvalStatus: 'pending', approvers: req.user._id });
    res.json({ success: true, data: entries });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Approving needs journal.approve; the creator cannot approve their own schedule (Root excepted),
// and when approvers are named only they (or an administrator) may approve.
router.post('/:id/approve', requireFinanceAccess('journal.approve'), async (req, res) => {
  try {
    const entry = await require('../models/RecurringEntry').RecurringEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (isSelfApproval(req.user, entry.createdBy)) {
      return res.status(403).json({ success: false, message: 'You cannot approve a recurring entry you created' });
    }
    const approvers: any[] = entry.approvers || [];
    if (approvers.length > 0 && !approvers.some(id => String(id) === String(req.user._id)) && !(await isAdmin(req.user))) {
      return res.status(403).json({ success: false, message: 'You are not an approver for this recurring entry' });
    }
    entry.approvalStatus = 'approved';
    await entry.save();
    res.json({ success: true, message: 'Entry approved' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/batch-approve', requireFinanceAccess('journal.approve'), validateBatchApprove, async (req, res) => {
  try {
    const { entryIds } = req.body;
    const RecurringEntry = require('../models/RecurringEntry').RecurringEntry;
    // Own schedules are never batch-approved (Root excepted)
    const filter: any = { _id: { $in: entryIds } };
    if (!isRoot(req.user)) filter.createdBy = { $ne: req.user._id };
    const result = await RecurringEntry.updateMany(filter, { approvalStatus: 'approved' });
    res.json({ success: true, message: `${result.modifiedCount} entries approved` });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Version Control
router.get('/:id/versions', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const entry = await require('../models/RecurringEntry').RecurringEntry.findById(req.params.id).populate('versionHistory.changedBy', 'name email');
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    res.json({ success: true, data: { currentVersion: entry.version, history: entry.versionHistory } });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/:id/rollback', notImplemented('Recurring entry version rollback'));

router.post('/:id/impact-analysis', notImplemented('Recurring entry impact analysis'));

export default router;
