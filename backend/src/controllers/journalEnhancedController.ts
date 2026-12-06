import { Request, Response } from 'express';
import JournalEntry from '../models/JournalEntry';
import { generateJournalEntryNumber } from '../utils/journalNumberGenerator';
import { applyAccountBalances, generateDueRecurringJournalEntries, isPeriodLocked } from '../utils/recurringJobsScheduler';
import JournalTemplate from '../models/JournalTemplate';
import AllocationRule from '../models/AllocationRule';
import Account from '../models/ChartOfAccount';
import ChartOfAccount from '../models/ChartOfAccount';
import DepartmentBudget from '../models/DepartmentBudget';
import mongoose from 'mongoose';
import { isSelfApproval } from '../middleware/financePermission.middleware';

// Period fields required by the JournalEntry schema, derived from the entry date.
const periodOf = (value: unknown) => {
  const date = value ? new Date(value as string) : new Date();
  return { entryDate: date, periodYear: date.getFullYear(), periodMonth: date.getMonth() + 1 };
};

// Lifecycle, approval and audit fields a client or a copied document must never carry over.
const FRESH_ENTRY_STATE = {
  status: 'DRAFT',
  isPosted: false,
  postingDate: undefined,
  postedBy: undefined,
  approvalStatus: 'PENDING',
  approvalWorkflow: [],
  isLocked: false,
  lockedBy: undefined,
  lockedDate: undefined,
  reversedEntryId: undefined,
  reversedBy: undefined,
  changeHistory: []
};


// Recurring Journal Entries (same routine as the daily scheduler)
export const generateRecurringEntries = async (req: Request, res: Response) => {
  try {
    const generated = await generateDueRecurringJournalEntries();
    res.json({ success: true, count: generated.length, data: generated });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Reversing Entries
export const createReversingEntry = async (req: Request, res: Response) => {
  try {
    const original = await JournalEntry.findById(req.params.id);
    if (!original) {
      return res.status(404).json({ success: false, message: 'Entry not found' });
    }
    if (original.status !== 'POSTED' && !original.isPosted) {
      return res.status(400).json({ success: false, message: 'Can only reverse posted entries' });
    }
    if (original.reversedEntryId) {
      return res.status(400).json({ success: false, message: 'Entry has already been reversed' });
    }

    const reversalPeriod = periodOf(req.body.reverseDate);
    const reversedLines = original.lines.map(line => ({
      ...(line as any).toObject(),
      _id: undefined,
      debit: line.credit,
      credit: line.debit,
      description: `Reversal: ${line.description}`
    }));

    const entryNumber = await generateJournalEntryNumber('REVERSING', 'GL');
    const reversingEntry = new JournalEntry({
      entryNumber,
      entryType: 'REVERSING',
      ...reversalPeriod,
      description: `Reversal of ${original.entryNumber}`,
      lines: reversedLines,
      totalDebit: original.totalDebit,
      totalCredit: original.totalCredit,
      isReversing: true,
      originalEntryId: original._id,
      createdBy: req.user._id
    });

    await reversingEntry.save();
    
    original.reversedEntryId = reversingEntry._id as mongoose.Types.ObjectId;
    original.reversedBy = req.user._id;
    original.reversalReason = req.body.reason || 'Manual reversal';
    await original.save();

    res.json({ success: true, data: reversingEntry });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Create from Template
export const createFromTemplate = async (req: Request, res: Response) => {
  try {
    const template = await JournalTemplate.findById(req.params.templateId);
    if (!template) {
      return res.status(404).json({ success: false, message: 'Template not found' });
    }

    const { date, reference, variables } = req.body;
    
    const lines = template.lines.map(line => {
      let debit = 0, credit = 0;
      
      if (line.debitFormula && variables) {
        debit = evaluateFormula(line.debitFormula, variables);
      }
      if (line.creditFormula && variables) {
        credit = evaluateFormula(line.creditFormula, variables);
      }
      
      return {
        account: line.accountId,
        debit,
        credit,
        description: line.description
      };
    });

    const entryNumber = await generateJournalEntryNumber('MANUAL', 'GL');
    const entry = new JournalEntry({
      entryNumber,
      entryType: 'TEMPLATE',
      ...periodOf(date),
      reference,
      description: template.description || template.name,
      lines,
      totalDebit: lines.reduce((sum, l) => sum + l.debit, 0),
      totalCredit: lines.reduce((sum, l) => sum + l.credit, 0),
      templateId: template._id,
      templateName: template.name,
      createdBy: req.user._id
    });

    await entry.save();
    
    template.usageCount += 1;
    await template.save();

    res.json({ success: true, data: entry });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Batch Import
export const batchImport = async (req: Request, res: Response) => {
  try {
    const { entries } = req.body;
    
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid entries data' });
    }

    const created = [];
    const errors = [];

    for (let i = 0; i < entries.length; i++) {
      try {
        // Imported entries are always drafts: status, approval and authorship come from the server
        const { _id, entryNumber, createdBy, updatedBy, ...fields } = entries[i] || {};
        const entry = new JournalEntry({
          ...fields,
          ...FRESH_ENTRY_STATE,
          entryNumber: await generateJournalEntryNumber('MANUAL', 'GL'),
          ...periodOf(fields.entryDate),
          createdBy: req.user._id
        });
        await entry.save();
        created.push(entry);
      } catch (error: any) {
        errors.push({ row: i + 1, error: error.message });
      }
    }

    res.json({ success: true, created: created.length, errors });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Apply Allocation Rule
export const applyAllocationRule = async (req: Request, res: Response) => {
  try {
    const rule = await AllocationRule.findById(req.params.ruleId);
    if (!rule || !rule.isActive) {
      return res.status(404).json({ success: false, message: 'Allocation rule not found or inactive' });
    }

    const { amount, date, description } = req.body;
    
    const total = Number(amount);
    if (!Number.isFinite(total) || total <= 0) {
      return res.status(400).json({ success: false, message: 'amount must be a positive number' });
    }

    const lines = rule.targets.map(target => ({
      account: target.accountId,
      debit: 0,
      credit: (total * target.percentage) / 100,
      description: `${description} - ${target.percentage}%`,
      department: target.departmentId,
      project: target.projectId
    }));

    lines.unshift({
      account: rule.sourceAccountId,
      debit: total,
      credit: 0,
      description: description,
      department: undefined as any,
      project: undefined as any
    });

    const entry = new JournalEntry({
      entryNumber: await generateJournalEntryNumber('MANUAL', 'GL'),
      ...periodOf(date),
      description: `Allocation: ${rule.name}`,
      lines,
      totalDebit: total,
      totalCredit: lines.slice(1).reduce((sum, l) => sum + l.credit, 0),
      createdBy: req.user._id
    });

    await entry.save();
    
    rule.lastRunDate = new Date();
    await rule.save();

    res.json({ success: true, data: entry });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Approval Workflow
export const approveEntry = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const entry = await JournalEntry.findById(req.params.id);
    if (!entry) {
      return res.status(404).json({ success: false, message: 'Entry not found' });
    }
    if (isSelfApproval(req.user, entry.createdBy)) {
      return res.status(403).json({ success: false, message: 'You cannot approve an entry you created' });
    }
    if (entry.approvalStatus === 'APPROVED') {
      return res.status(400).json({ success: false, message: 'Entry is already approved' });
    }
    if (['POSTED', 'REVERSED', 'CANCELLED'].includes(entry.status)) {
      return res.status(400).json({ success: false, message: `Cannot approve a ${entry.status.toLowerCase()} entry` });
    }

    entry.approvalStatus = 'APPROVED';
    if (['DRAFT', 'PENDING_APPROVAL'].includes(entry.status)) entry.status = 'APPROVED';
    entry.approvalWorkflow.push({
      level: entry.approvalWorkflow.length + 1,
      approverId: req.user._id,
      status: 'APPROVED',
      date: new Date(),
      comments: req.body?.comments
    });

    await entry.save();

    res.json({ success: true, data: entry });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Bulk Post
export const bulkPost = async (req: Request, res: Response) => {
  try {
    const { entryIds } = req.body;
    if (!Array.isArray(entryIds) || !entryIds.every((id: unknown) => mongoose.Types.ObjectId.isValid(String(id)))) {
      return res.status(400).json({ success: false, message: 'entryIds must be an array of entry IDs' });
    }
    
    // approvalStatus enum is uppercase; only approved, unposted entries are eligible
    const entries = await JournalEntry.find({
      _id: { $in: entryIds },
      isPosted: false,
      status: { $nin: ['POSTED', 'REVERSED', 'CANCELLED'] },
      approvalStatus: 'APPROVED'
    });

    let posted = 0;
    const skipped: Array<{ id: string; reason: string }> = [];
    for (const entry of entries) {
      if (await isPeriodLocked(entry.periodYear, entry.periodMonth)) {
        skipped.push({ id: String(entry._id), reason: 'Period is locked' });
        continue;
      }
      // Account balances move with the posting, as in the general-ledger post endpoint
      await applyAccountBalances(entry.lines);
      entry.isPosted = true;
      entry.status = 'POSTED';
      entry.postingDate = new Date();
      entry.postedBy = req.user._id;
      await entry.save();
      posted++;
    }

    res.json({ success: true, count: posted, skipped });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Budget Impact Preview
export const getBudgetImpact = async (req: Request, res: Response) => {
  try {
    const { lines } = req.body;
    
    const impacts = [];
    for (const line of lines) {
      if (line.departmentId) {
        const budget = await DepartmentBudget.findOne({
          departmentId: line.departmentId,
          status: 'approved'
        });
        
        if (budget) {
          impacts.push({
            departmentId: line.departmentId,
            amount: line.debit || line.credit,
            budgetId: budget._id,
            remaining: budget.totalBudget - budget.spentBudget,
            percentage: ((budget.spentBudget + (line.debit || line.credit)) / budget.totalBudget) * 100
          });
        }
      }
    }

    res.json({ success: true, data: impacts });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Smart Account Suggestions
export const getAccountSuggestions = async (req: Request, res: Response) => {
  try {
    const description = String(req.query.description || '').trim();
    if (!description) {
      return res.json({ success: true, data: [] });
    }
    
    // Find similar entries
    const similarEntries = await JournalEntry.find({
      description: { $regex: description.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' },
      isPosted: true
    }).limit(10);

    const accountIds = new Set();
    similarEntries.forEach(entry => {
      entry.lines.forEach(line => accountIds.add(line.account.toString()));
    });

    const accounts = await ChartOfAccount.find({ _id: { $in: Array.from(accountIds) } });

    res.json({ success: true, data: accounts });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Add Attachment
export const addAttachment = async (req: Request, res: Response) => {
  try {
    const entry = await JournalEntry.findById(req.params.id);
    if (!entry) {
      return res.status(404).json({ success: false, message: 'Entry not found' });
    }

    // Only files uploaded through POST /api/journal-entries/:id/attachment can be linked
    const { url } = req.body;
    if (typeof url !== 'string' || !/^\/uploads\/journal-entries\/[\w.-]+$/.test(url)) {
      return res.status(400).json({ success: false, message: 'url must reference an uploaded journal attachment' });
    }
    entry.attachments.push(url);
    await entry.save();

    res.json({ success: true, data: entry });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Copy Entry
export const copyEntry = async (req: Request, res: Response) => {
  try {
    const original = await JournalEntry.findById(req.params.id);
    if (!original) {
      return res.status(404).json({ success: false, message: 'Entry not found' });
    }

    const { _id, createdAt, updatedAt, ...source } = original.toObject();
    const copy = new JournalEntry({
      ...source,
      ...FRESH_ENTRY_STATE,
      ...periodOf(new Date()),
      entryNumber: await generateJournalEntryNumber('MANUAL', 'GL'),
      autoPost: false,
      createdBy: req.user._id,
      updatedBy: undefined
    });

    await copy.save();

    res.json({ success: true, data: copy });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Helper functions
function evaluateFormula(formula: string, variables: any): number {
  try {
    let result = formula;
    Object.keys(variables).forEach(key => {
      result = result.replace(new RegExp(`\\{${key}\\}`, 'g'), String(variables[key]));
    });
    // Safe evaluation - only allow basic math
    const sanitized = result.replace(/[^0-9+\-*/().\s]/g, '');
    return Function('"use strict"; return (' + sanitized + ')')();
  } catch {
    return 0;
  }
}


