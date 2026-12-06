import express from 'express';
import JournalEntry from '../models/JournalEntry';
import JournalEntryTemplate from '../models/JournalEntryTemplate';
import ChartOfAccount from '../models/ChartOfAccount';
import { GLBudget } from '../models/GLBudget';
import AllocationRule from '../models/AllocationRule';
import ReferenceBalance from '../models/ReferenceBalance';
import { protect, requireAdminOrRoot } from '../middleware/auth.middleware';
import { requireFinanceAccess, isSelfApproval } from '../middleware/financePermission.middleware';
import { hasPermission } from '../utils/effectivePermissions';
import { UPLOADS_DIR, PUBLIC_UPLOADS_DIR } from '../middleware/upload.middleware';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { logger } from '../utils/logger';
import { generateDueRecurringJournalEntries } from '../utils/recurringJobsScheduler';

const router = express.Router();
router.use(protect);

// Attachments live in the private uploads volume (never served statically) under random
// server-side names; the extension comes from the MIME allow-list, never from the client.
const ATTACHMENT_DIR = path.join(UPLOADS_DIR, 'journal-entries');
// Attachments saved before this change sit in the public folder; they stay readable via the download route.
const LEGACY_ATTACHMENT_DIR = path.join(PUBLIC_UPLOADS_DIR, 'journal-entries');
const ATTACHMENT_URL_PREFIX = '/uploads/journal-entries/';
const ATTACHMENT_TYPES: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'text/csv': '.csv'
};
fs.mkdirSync(ATTACHMENT_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, ATTACHMENT_DIR),
    filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${ATTACHMENT_TYPES[file.mimetype]}`)
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (ATTACHMENT_TYPES[file.mimetype]) return cb(null, true);
    cb(new Error(`File type ${file.mimetype} is not allowed`));
  }
});

// CSV imports are parsed straight from memory and never stored.
const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (['text/csv', 'application/vnd.ms-excel', 'text/plain'].includes(file.mimetype)) return cb(null, true);
    cb(new Error('Only CSV files can be imported'));
  }
});

/** Absolute path of a stored attachment URL, or null when it is not a journal attachment on disk. */
const resolveAttachment = (url: unknown): string | null => {
  if (typeof url !== 'string' || !url.startsWith(ATTACHMENT_URL_PREFIX)) return null;
  const name = path.basename(url.slice(ATTACHMENT_URL_PREFIX.length));
  if (!name || name.startsWith('.')) return null;
  for (const dir of [ATTACHMENT_DIR, LEGACY_ATTACHMENT_DIR]) {
    const candidate = path.join(dir, name);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
};

// Fields the server owns: status, approval, posting, locking and audit trail.
const PROTECTED_ENTRY_FIELDS = [
  '_id', 'entryNumber', 'status', 'isPosted', 'postingDate', 'postedBy', 'approvalStatus', 'createdBy', 'updatedBy',
  'reversedBy', 'reversedEntryId', 'originalEntryId', 'isLocked', 'lockedBy', 'lockedDate', 'changeHistory',
  'periodYear', 'periodMonth', 'budgetCheckPerformed', 'budgetWarnings', 'createdAt', 'updatedAt'
];
const pickEntryFields = (body: any): Record<string, any> => {
  const data: Record<string, any> = {};
  for (const [key, value] of Object.entries(body || {})) {
    if (!PROTECTED_ENTRY_FIELDS.includes(key) && !key.startsWith('$')) data[key] = value;
  }
  // Approvers can be named, but every level starts pending
  if (Array.isArray(data.approvalWorkflow)) {
    data.approvalWorkflow = data.approvalWorkflow.map((w: any) => ({ level: w.level, approverId: w.approverId, status: 'PENDING' }));
  }
  return data;
};

// Evaluates + - * / and parentheses over numbers. Template formulas are data, never executed as code.
const evaluateFormula = (formula: string, variables: Record<string, unknown>): number => {
  const expression = formula.replace(/{{(\w+)}}/g, (_, name) => {
    const value = Number(variables?.[name]);
    if (!Number.isFinite(value)) throw new Error(`Template variable ${name} must be a number`);
    return `(${value})`;
  });
  let pos = 0;
  const peek = () => {
    while (pos < expression.length && /\s/.test(expression[pos])) pos++;
    return expression[pos];
  };
  const parsePrimary = (): number => {
    const ch = peek();
    if (ch === '(') {
      pos++;
      const value = parseSum();
      if (peek() !== ')') throw new Error('Invalid template formula');
      pos++;
      return value;
    }
    if (ch === '-') { pos++; return -parsePrimary(); }
    if (ch === '+') { pos++; return parsePrimary(); }
    const match = expression.slice(pos).match(/^\d+(\.\d+)?(e[+-]?\d+)?/i);
    if (!match) throw new Error('Invalid template formula');
    pos += match[0].length;
    return Number(match[0]);
  };
  const parseProduct = (): number => {
    let value = parsePrimary();
    for (let op = peek(); op === '*' || op === '/'; op = peek()) {
      pos++;
      const right = parsePrimary();
      value = op === '*' ? value * right : value / right;
    }
    return value;
  };
  const parseSum = (): number => {
    let value = parseProduct();
    for (let op = peek(); op === '+' || op === '-'; op = peek()) {
      pos++;
      const right = parseProduct();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  };
  const result = parseSum();
  if (peek() !== undefined || !Number.isFinite(result)) throw new Error('Invalid template formula');
  return result;
};

// Generate entry number
const generateEntryNumber = async (fiscalYear: number) => {
  const count = await JournalEntry.countDocuments({ periodYear: fiscalYear });
  return `JE/${fiscalYear}-${(fiscalYear + 1).toString().slice(-2)}/${String(count + 1).padStart(5, '0')}`;
};

// Check period lock
const checkPeriodLock = async (year: number, month: number) => {
  const locked = await JournalEntry.findOne({ periodYear: year, periodMonth: month, isLocked: true });
  return !!locked;
};

// Budget check
const performBudgetCheck = async (lines: any[], year: number) => {
  const warnings = [];
  for (const line of lines) {
    const budget = await GLBudget.findOne({ account: line.account, fiscalYear: year, status: 'APPROVED' });
    if (budget) {
      const entries = await JournalEntry.find({ 'lines.account': line.account, periodYear: year, status: 'POSTED' });
      const actualAmount = entries.reduce((sum, e) => sum + e.lines.filter(l => l.account.toString() === line.account.toString()).reduce((s, l) => s + l.debit - l.credit, 0), 0);
      const newAmount = actualAmount + (line.debit - line.credit);
      
      const totalBudget = budget.budgetAmount || 0;
      if (newAmount > totalBudget) {
        warnings.push({
          account: line.account,
          budgetAmount: totalBudget,
          actualAmount: newAmount,
          variance: newAmount - totalBudget,
          message: `Exceeds budget by ${newAmount - totalBudget}`
        });
      }
    }
  }
  return warnings;
};

// Apply allocation rules
const applyAllocationRules = async (lines: any[]) => {
  const expandedLines = [];
  for (const line of lines) {
    const rule = await AllocationRule.findOne({ sourceAccount: line.account, isActive: true });
    if (rule) {
      for (const target of rule.targets) {
        expandedLines.push({
          ...line,
          account: target.accountId,
          costCenter: target.costCenterId,
          debit: line.debit * (target.percentage / 100),
          credit: line.credit * (target.percentage / 100),
          description: `${line.description} - Allocated ${target.percentage}%`
        });
      }
    } else {
      expandedLines.push(line);
    }
  }
  return expandedLines;
};

// VALIDATE Journal Entry (Real-time)
router.post('/validate', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const { lines, date } = req.body;
    const year = new Date(date).getFullYear();
    const budgetWarnings = await performBudgetCheck(lines, year);
    res.json({ success: true, budgetWarnings });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// CREATE Journal Entry
router.post('/', requireFinanceAccess('journal.create'), async (req, res) => {
  try {
    const { entryDate, lines } = req.body;
    const year = new Date(entryDate).getFullYear();
    const month = new Date(entryDate).getMonth() + 1;

    if (await checkPeriodLock(year, month)) {
      return res.status(400).json({ success: false, message: 'Period is locked' });
    }

    // Auto-posting recurring entries skip the post step, so only users who may post can enable it
    if (req.body.autoPost && !(await hasPermission(req.user, 'journal.post'))) {
      return res.status(403).json({ success: false, message: 'journal.post is required to create auto-posting entries' });
    }

    const entryNumber = await generateEntryNumber(year);
    const allocatedLines = await applyAllocationRules(lines);
    const budgetWarnings = await performBudgetCheck(allocatedLines, year);

    const entry = new JournalEntry({
      ...pickEntryFields(req.body),
      entryNumber,
      status: 'DRAFT',
      lines: allocatedLines,
      periodYear: year,
      periodMonth: month,
      budgetCheckPerformed: true,
      budgetWarnings,
      createdBy: req.user._id
    });
    
    // Track changes
    entry.changeHistory.push({
      changedBy: req.user?.id,
      changedAt: new Date(),
      field: 'created',
      oldValue: null,
      newValue: 'Entry created'
    });
    
    await entry.save();
    res.status(201).json({ success: true, data: entry, budgetWarnings });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// GET All Journal Entries
router.get('/', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const { status, type, fromDate, toDate, year, month } = req.query;
    const page = Math.max(parseInt(String(req.query.page), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || 50, 1), 100);
    const filter: any = {};
    if (status) filter.status = String(status);
    if (type) filter.entryType = String(type);
    if (year) filter.periodYear = parseInt(year as string);
    if (month) filter.periodMonth = parseInt(month as string);
    if (fromDate || toDate) filter.entryDate = {};
    if (fromDate) filter.entryDate.$gte = new Date(fromDate as string);
    if (toDate) filter.entryDate.$lte = new Date(toDate as string);

    const [entries, total] = await Promise.all([
      JournalEntry.find(filter)
        .populate('lines.account', 'code name type contactInfo')
        .sort({ entryDate: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      JournalEntry.countDocuments(filter)
    ]);
    res.json({ success: true, data: entries, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });
  } catch (error: any) {
    logger.error('Journal entries fetch error', { message: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET Journal Entry Stats
router.get('/stats', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const stats = {
      total: await JournalEntry.countDocuments(),
      draft: await JournalEntry.countDocuments({ status: 'DRAFT' }),
      posted: await JournalEntry.countDocuments({ status: 'POSTED' }),
      recurring: await JournalEntry.countDocuments({ isRecurring: true }),
      totalDebit: (await JournalEntry.aggregate([{ $match: { status: 'POSTED' } }, { $group: { _id: null, total: { $sum: '$totalDebit' } } }]))[0]?.total || 0,
      totalCredit: (await JournalEntry.aggregate([{ $match: { status: 'POSTED' } }, { $group: { _id: null, total: { $sum: '$totalCredit' } } }]))[0]?.total || 0
    };
    res.json({ success: true, data: stats });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST Journal Entry - Approve
router.post('/:id/approve', requireFinanceAccess('journal.approve'), async (req, res) => {
  try {
    const entry = await JournalEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (isSelfApproval(req.user, entry.createdBy)) {
      return res.status(403).json({ success: false, message: 'You cannot approve an entry you created' });
    }

    const level = entry.approvalWorkflow.find(w => w.approverId.toString() === String(req.user._id) && w.status === 'PENDING');
    if (!level) return res.status(403).json({ success: false, message: 'Not authorized to approve' });
    
    level.status = 'APPROVED';
    level.date = new Date();
    level.comments = req.body.comments;
    
    if (entry.approvalWorkflow.every(w => w.status === 'APPROVED')) {
      entry.approvalStatus = 'APPROVED';
      entry.status = 'APPROVED';
    }
    
    entry.changeHistory.push({
      changedBy: req.user?.id,
      changedAt: new Date(),
      field: 'approval',
      oldValue: 'PENDING',
      newValue: 'APPROVED'
    });
    
    await entry.save();
    res.json({ success: true, data: entry });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Journal Entry - Post
router.post('/:id/post', requireFinanceAccess('journal.post'), async (req, res) => {
  try {
    const entry = await JournalEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (entry.status === 'POSTED') return res.status(400).json({ success: false, message: 'Entry already posted' });
    if (['REVERSED', 'CANCELLED'].includes(entry.status)) {
      return res.status(400).json({ success: false, message: `Cannot post a ${entry.status.toLowerCase()} entry` });
    }
    // Separation of duties: an entry nobody else approved must be posted by someone other than its creator
    if (entry.approvalStatus !== 'APPROVED' && isSelfApproval(req.user, entry.createdBy)) {
      return res.status(403).json({ success: false, message: 'Your own entry must be approved or posted by another user' });
    }

    if (await checkPeriodLock(entry.periodYear, entry.periodMonth)) {
      return res.status(400).json({ success: false, message: 'Period is locked' });
    }
    
    entry.status = 'POSTED';
    entry.postingDate = new Date();
    entry.postedBy = req.user?.id;
    
    entry.changeHistory.push({
      changedBy: req.user?.id,
      changedAt: new Date(),
      field: 'status',
      oldValue: 'DRAFT',
      newValue: 'POSTED'
    });
    
    await entry.save();
    
    // Update account balances
    for (const line of entry.lines) {
      await ChartOfAccount.findByIdAndUpdate(line.account, {
        $inc: { balance: line.debit - line.credit }
      });
    }
    
    // Auto-create references if JE has reference field (Tally-style)
    let referencesCreated = 0;
    if (entry.reference && req.body.createReferences !== false) {
      try {
        for (const line of entry.lines) {
          if (line.debit > 0 || line.credit > 0) {
            const existing = await ReferenceBalance.findOne({ 
              journalEntryId: entry._id, 
              accountId: line.account 
            });
            
            if (!existing) {
              const amount = line.debit > 0 ? line.debit : line.credit;
              const refBalance = new ReferenceBalance({
                journalEntryId: entry._id,
                entryNumber: entry.entryNumber,
                reference: entry.reference,
                date: entry.entryDate,
                description: line.description || entry.description,
                accountId: line.account,
                totalAmount: amount,
                paidAmount: 0,
                outstandingAmount: amount
              });
              
              await refBalance.save();
              referencesCreated++;
            }
          }
        }
      } catch (refError: any) {
        logger.error('Error creating references', { message: refError?.message });
        // Don't fail the posting if reference creation fails
      }
    }
    
    res.json({ 
      success: true, 
      data: entry, 
      message: 'Entry posted successfully',
      referencesCreated
    });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Batch Post
router.post('/batch-post', requireFinanceAccess('journal.post'), async (req, res) => {
  try {
    const { entryIds } = req.body;
    if (!Array.isArray(entryIds) || !entryIds.every((id: unknown) => mongoose.Types.ObjectId.isValid(String(id)))) {
      return res.status(400).json({ success: false, message: 'entryIds must be an array of entry IDs' });
    }
    const posted = [];

    for (const id of entryIds) {
      const entry = await JournalEntry.findById(id);
      if (entry && entry.status === 'APPROVED' && !(await checkPeriodLock(entry.periodYear, entry.periodMonth))) {
        entry.status = 'POSTED';
        entry.postingDate = new Date();
        entry.postedBy = req.user?.id;
        await entry.save();
        
        for (const line of entry.lines) {
          await ChartOfAccount.findByIdAndUpdate(line.account, {
            $inc: { balance: line.debit - line.credit }
          });
        }
        posted.push(entry);
      }
    }
    
    res.json({ success: true, data: posted, message: `${posted.length} entries posted` });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Journal Entry - Reverse
router.post('/:id/reverse', requireFinanceAccess('journal.post'), async (req, res) => {
  try {
    const original = await JournalEntry.findById(req.params.id);
    if (!original) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (original.status !== 'POSTED') return res.status(400).json({ success: false, message: 'Can only reverse posted entries' });
    const today = new Date();
    if (await checkPeriodLock(today.getFullYear(), today.getMonth() + 1)) {
      return res.status(400).json({ success: false, message: 'Current period is locked' });
    }

    const reversedLines = original.lines.map(line => ({
      account: line.account,
      debit: line.credit,
      credit: line.debit,
      description: `REVERSAL: ${line.description}`,
      costCenter: line.costCenter,
      department: line.department,
      project: line.project
    }));
    
    const entryNumber = await generateEntryNumber(new Date().getFullYear());
    const reversalEntry = new JournalEntry({
      entryNumber,
      entryType: 'REVERSING',
      status: 'POSTED',
      entryDate: new Date(),
      postingDate: new Date(),
      periodYear: new Date().getFullYear(),
      periodMonth: new Date().getMonth() + 1,
      description: `REVERSAL: ${original.description}`,
      reference: original.entryNumber,
      lines: reversedLines,
      totalDebit: original.totalCredit,
      totalCredit: original.totalDebit,
      originalEntryId: original._id,
      createdBy: req.user?.id,
      postedBy: req.user?.id,
      reversalReason: req.body.reason
    });
    
    await reversalEntry.save();
    
    original.status = 'REVERSED';
    original.reversedEntryId = reversalEntry._id;
    original.reversedBy = req.user?.id;
    await original.save();
    
    // Update account balances
    for (const line of reversedLines) {
      await ChartOfAccount.findByIdAndUpdate(line.account, {
        $inc: { balance: line.debit - line.credit }
      });
    }
    
    res.json({ success: true, data: reversalEntry, message: 'Entry reversed successfully' });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Copy Entry
router.post('/:id/copy', requireFinanceAccess('journal.create'), async (req, res) => {
  try {
    const original = await JournalEntry.findById(req.params.id);
    if (!original) return res.status(404).json({ success: false, message: 'Entry not found' });
    
    const entryNumber = await generateEntryNumber(new Date().getFullYear());
    const source = original.toObject();
    const copied = new JournalEntry({
      ...source,
      _id: undefined,
      entryNumber,
      status: 'DRAFT',
      isPosted: false,
      entryDate: req.body.entryDate || new Date(),
      postingDate: undefined,
      postedBy: undefined,
      // The copy is a new document: approval, reversal and locking state start fresh
      approvalStatus: 'PENDING',
      approvalWorkflow: (source.approvalWorkflow || []).map((w: any) => ({ level: w.level, approverId: w.approverId, status: 'PENDING' })),
      reversedEntryId: undefined,
      reversedBy: undefined,
      reversalReason: undefined,
      isLocked: false,
      lockedBy: undefined,
      lockedDate: undefined,
      autoPost: source.autoPost && (await hasPermission(req.user, 'journal.post')),
      periodYear: new Date(req.body.entryDate || new Date()).getFullYear(),
      periodMonth: new Date(req.body.entryDate || new Date()).getMonth() + 1,
      createdBy: req.user._id,
      updatedBy: undefined,
      changeHistory: []
    });
    
    await copied.save();
    res.status(201).json({ success: true, data: copied });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Create from Template
router.post('/from-template/:templateId', requireFinanceAccess('journal.create'), async (req, res) => {
  try {
    const template = await JournalEntryTemplate.findById(req.params.templateId);
    if (!template) return res.status(404).json({ success: false, message: 'Template not found' });

    const { entryDate } = req.body;
    const variables = req.body.variables && typeof req.body.variables === 'object' ? req.body.variables : {};
    const year = new Date(entryDate).getFullYear();
    const entryNumber = await generateEntryNumber(year);

    // Replace variables in lines
    const lines = template.lines.map(line => {
      const newLine: any = { ...line };
      if (line.accountVariable && variables[line.accountVariable]) newLine.account = variables[line.accountVariable];
      if (line.debitVariable && variables[line.debitVariable]) newLine.debit = variables[line.debitVariable];
      if (line.creditVariable && variables[line.creditVariable]) newLine.credit = variables[line.creditVariable];
      if (line.debitFormula) newLine.debit = evaluateFormula(line.debitFormula, variables);
      if (line.creditFormula) newLine.credit = evaluateFormula(line.creditFormula, variables);
      return newLine;
    });
    
    const entry = new JournalEntry({
      entryNumber,
      entryType: 'TEMPLATE',
      status: 'DRAFT',
      entryDate,
      periodYear: year,
      periodMonth: new Date(entryDate).getMonth() + 1,
      description: template.description || template.name,
      lines,
      totalDebit: lines.reduce((sum, l) => sum + (l.debit || 0), 0),
      totalCredit: lines.reduce((sum, l) => sum + (l.credit || 0), 0),
      templateId: template._id,
      templateName: template.name,
      isRecurring: template.isRecurring,
      recurringFrequency: template.recurringFrequency,
      autoPost: template.autoPost && (await hasPermission(req.user, 'journal.post')),
      createdBy: req.user._id
    });

    await entry.save();
    template.usageCount++;
    await template.save();
    
    res.status(201).json({ success: true, data: entry });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Generate Recurring Entries
router.post('/generate-recurring', requireFinanceAccess('journal.post'), async (req, res) => {
  try {
    // Same routine as the daily scheduler: vetted parents only, autoPost honoured unless the period is locked
    const created = await generateDueRecurringJournalEntries();
    res.json({ success: true, data: created, message: `${created.length} recurring entries generated` });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// POST Bulk Import from CSV
router.post('/bulk-import', requireFinanceAccess('journal.create'), csvUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });
    
    const fileContent = req.file.buffer.toString('utf-8');
    const rows = fileContent.split('\n').slice(1);
    const created = [];
    
    for (const row of rows) {
      if (!row.trim()) continue;
      const [entryDate, description, linesJson] = row.split(',');
      
      const year = new Date(entryDate).getFullYear();
      const entryNumber = await generateEntryNumber(year);
      
      const lines = JSON.parse(linesJson);
      const je = new JournalEntry({
        entryNumber,
        entryType: 'MANUAL',
        status: 'DRAFT',
        entryDate: new Date(entryDate),
        date: new Date(entryDate),
        periodYear: year,
        periodMonth: new Date(entryDate).getMonth() + 1,
        description,
        lines,
        totalDebit: lines.reduce((sum: number, l: any) => sum + l.debit, 0),
        totalCredit: lines.reduce((sum: number, l: any) => sum + l.credit, 0),
        createdBy: req.user._id
      });
      
      await je.save();
      created.push(je);
    }
    
    res.status(201).json({ success: true, data: created, message: `${created.length} entries imported` });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Lock Period
// Locking a period is restricted to administrators, like period closing
router.post('/lock-period', requireAdminOrRoot, async (req, res) => {
  try {
    const year = parseInt(String(req.body.year), 10);
    const month = parseInt(String(req.body.month), 10);
    if (!year || !month || month < 1 || month > 12) {
      return res.status(400).json({ success: false, message: 'year and month (1-12) are required' });
    }
    await JournalEntry.updateMany(
      { periodYear: year, periodMonth: month },
      { isLocked: true, lockedBy: req.user._id, lockedDate: new Date() }
    );
    res.json({ success: true, message: `Period ${year}-${month} locked` });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// POST Upload Attachment
router.post('/:id/attachment', requireFinanceAccess('journal.edit'), upload.single('file'), async (req, res) => {
  try {
    const entry = await JournalEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (!req.file) return res.status(400).json({ success: false, message: 'No file uploaded' });

    entry.attachments.push(`${ATTACHMENT_URL_PREFIX}${req.file.filename}`);
    await entry.save();
    
    res.json({ success: true, data: entry });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// GET Download Attachment: :index is the position in entry.attachments (0-based)
router.get('/:id/attachments/:index', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ success: false, message: 'Invalid entry ID' });
    }
    const entry = await JournalEntry.findById(req.params.id).select('entryNumber attachments').lean();
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });

    const index = parseInt(req.params.index, 10);
    const filePath = Number.isInteger(index) ? resolveAttachment(entry.attachments?.[index]) : null;
    if (!filePath) return res.status(404).json({ success: false, message: 'Attachment not found' });

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.download(filePath, `${entry.entryNumber}-attachment-${index + 1}${path.extname(filePath)}`.replace(/[^\w.-]/g, '_'), err => {
      if (err && !res.headersSent) {
        logger.error('Journal attachment download error', { message: err.message });
        res.status(500).json({ success: false, message: 'Could not read attachment' });
      }
    });
  } catch (error: any) {
    logger.error('Journal attachment download error', { message: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

// GET Entry by ID
router.get('/:id', requireFinanceAccess('journal.view'), async (req, res) => {
  try {
    const entry = await JournalEntry.findById(req.params.id)
      .populate('lines.account', 'code name type contactInfo')
      .populate('createdBy', 'name email')
      .populate('postedBy', 'name email')
      .lean();
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    res.json({ success: true, data: entry });
  } catch (error: any) {
    logger.error('Error fetching journal entry', { message: error.message });
    res.status(500).json({ success: false, message: error.message });
  }
});

// PUT Update Entry
router.put('/:id', requireFinanceAccess('journal.edit'), async (req, res) => {
  try {
    const entry = await JournalEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (entry.status !== 'DRAFT') return res.status(400).json({ success: false, message: 'Can only update draft entries' });
    if (req.body.autoPost && !(await hasPermission(req.user, 'journal.post'))) {
      return res.status(403).json({ success: false, message: 'journal.post is required to enable auto-posting' });
    }

    const updates = pickEntryFields(req.body);

    // Track changes
    Object.keys(updates).forEach(key => {
      if (JSON.stringify(entry[key]) !== JSON.stringify(updates[key])) {
        entry.changeHistory.push({
          changedBy: req.user._id,
          changedAt: new Date(),
          field: key,
          oldValue: entry[key],
          newValue: updates[key]
        });
      }
    });

    Object.assign(entry, updates);
    // Editing invalidates any earlier approval
    if (entry.approvalStatus === 'APPROVED') entry.approvalStatus = 'PENDING';
    entry.updatedBy = req.user._id;
    await entry.save();
    
    res.json({ success: true, data: entry });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
});

// DELETE Entry
router.delete('/:id', requireFinanceAccess('journal.delete'), async (req, res) => {
  try {
    const entry = await JournalEntry.findById(req.params.id);
    if (!entry) return res.status(404).json({ success: false, message: 'Entry not found' });
    if (entry.status !== 'DRAFT') return res.status(400).json({ success: false, message: 'Can only delete draft entries' });
    
    await entry.deleteOne();
    res.json({ success: true, message: 'Entry deleted' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
});

export default router;

