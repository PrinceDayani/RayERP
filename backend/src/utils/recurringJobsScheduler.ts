import cron from 'node-cron';
import mongoose from 'mongoose';
import { Invoice } from '../models/Finance';
import JournalEntry from '../models/JournalEntry';
import ChartOfAccount from '../models/ChartOfAccount';
import AllocationRule from '../models/AllocationRule';
import { RecurringEntry } from '../models/RecurringEntry';
import { generateInvoiceNumber, generateJournalEntryNumber } from './journalNumberGenerator';
import emailService from '../services/emailService';
import { logger } from './logger';
import { cronOptions, exclusive } from './jobLock';

const OPEN_INVOICE_STATUSES = ['SENT', 'VIEWED', 'PARTIALLY_PAID', 'OVERDUE'];
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Next occurrence for the frequencies used by Invoice / JournalEntry (MONTHLY, QUARTERLY,
 * SEMI_ANNUALLY, ANNUALLY) and RecurringEntry / AllocationRule (daily ... yearly).
 * Null for anything else (e.g. custom cron schedules), which callers skip.
 */
export const calculateNextDate = (currentDate: Date, frequency: string): Date | null => {
  const next = new Date(currentDate);
  switch ((frequency || '').toUpperCase()) {
    case 'DAILY': next.setDate(next.getDate() + 1); break;
    case 'WEEKLY': next.setDate(next.getDate() + 7); break;
    case 'MONTHLY': next.setMonth(next.getMonth() + 1); break;
    case 'QUARTERLY': next.setMonth(next.getMonth() + 3); break;
    case 'SEMI_ANNUALLY': next.setMonth(next.getMonth() + 6); break;
    case 'YEARLY':
    case 'ANNUALLY': next.setFullYear(next.getFullYear() + 1); break;
    default: return null;
  }
  return next;
};

export const isPeriodLocked = async (year: number, month: number) =>
  !!(await JournalEntry.exists({ periodYear: year, periodMonth: month, isLocked: true }));

// Moves account balances for a posted entry, debit-normal for assets and expenses (as the GL post does).
export const applyAccountBalances = async (lines: Array<{ account: any; debit: number; credit: number }>) => {
  for (const line of lines) {
    const account = await ChartOfAccount.findById(line.account).select('type');
    if (!account) continue;
    const change = ['ASSET', 'EXPENSE'].includes(String(account.type).toUpperCase())
      ? line.debit - line.credit
      : line.credit - line.debit;
    await ChartOfAccount.updateOne({ _id: account._id }, { $inc: { balance: change } });
  }
};

// Copy of a source document without identity, lifecycle, approval or audit fields.
const withoutState = (source: any, extraKeys: string[] = []) => {
  const omit = new Set([
    '_id', '__v', 'createdAt', 'updatedAt', 'entryNumber', 'invoiceNumber', 'status', 'isPosted', 'postingDate',
    'postedBy', 'approvalStatus', 'approvalWorkflow', 'approvedBy', 'approvedAt', 'isLocked', 'lockedBy', 'lockedDate',
    'reversedEntryId', 'reversedBy', 'reversalReason', 'originalEntryId', 'changeHistory', 'journalEntryId', 'payments',
    'paidDate', 'sentDate', 'viewedDate', 'eInvoiceIRN', 'eInvoiceAckNo', 'eInvoiceAckDate', 'eInvoiceQRCode',
    'remindersSent', 'lastReminderDate', 'dunningLevel', 'updatedBy', ...extraKeys
  ]);
  return Object.fromEntries(Object.entries(source).filter(([key]) => !omit.has(key)));
};

/**
 * Creates the due occurrence of every recurring invoice (Invoice.isRecurring with
 * nextRecurringDate reached) as a DRAFT and advances the parent. Returns the new invoices.
 */
export const generateDueRecurringInvoices = async (createdBy?: mongoose.Types.ObjectId) => {
  const today = new Date();
  const parents = await Invoice.find({
    isRecurring: true,
    nextRecurringDate: { $lte: today },
    status: { $ne: 'CANCELLED' },
    $or: [{ recurringEndDate: { $gte: today } }, { recurringEndDate: null }]
  });

  const generated = [];
  for (const parent of parents) {
    const next = calculateNextDate(parent.nextRecurringDate!, parent.recurringFrequency!);
    if (!next) {
      logger.warn('Recurring invoice has an unsupported frequency; skipped', { invoiceId: parent._id, frequency: parent.recurringFrequency });
      continue;
    }
    const source = parent.toObject();
    const termDays = Math.max(0, Math.round((source.dueDate.getTime() - source.invoiceDate.getTime()) / DAY_MS));
    const invoice = new Invoice({
      ...withoutState(source, ['isRecurring', 'nextRecurringDate', 'recurringStartDate', 'recurringEndDate']),
      invoiceNumber: await generateInvoiceNumber(source.invoiceType === 'PURCHASE' ? 'PURCHASE' : 'SALES'),
      parentInvoiceId: parent._id,
      invoiceDate: today,
      dueDate: new Date(today.getTime() + termDays * DAY_MS),
      status: 'DRAFT',
      approvalStatus: 'PENDING',
      paidAmount: 0,
      balanceAmount: source.totalAmount,
      lateFeeAmount: 0,
      createdBy: createdBy || parent.createdBy
    });
    await invoice.save();

    parent.nextRecurringDate = next;
    await parent.save();
    generated.push(invoice);
  }
  return generated;
};

/**
 * Creates the due occurrence of every vetted (APPROVED or POSTED) recurring journal entry and
 * advances the parent. Parents marked autoPost are posted straight away unless the period is
 * locked; all others are created as drafts. Returns the new entries.
 */
export const generateDueRecurringJournalEntries = async () => {
  const today = new Date();
  const parents = await JournalEntry.find({
    isRecurring: true,
    nextRecurringDate: { $lte: today },
    status: { $in: ['APPROVED', 'POSTED'] },
    $or: [{ recurringEndDate: { $gte: today } }, { recurringEndDate: null }]
  });

  const created = [];
  for (const parent of parents) {
    const next = calculateNextDate(parent.nextRecurringDate!, parent.recurringFrequency!);
    if (!next) {
      logger.warn('Recurring journal entry has an unsupported frequency; skipped', { entryId: parent._id, frequency: parent.recurringFrequency });
      continue;
    }
    const periodYear = today.getFullYear();
    const periodMonth = today.getMonth() + 1;
    const post = parent.autoPost && !(await isPeriodLocked(periodYear, periodMonth));

    const entry = new JournalEntry({
      ...withoutState(parent.toObject(), ['isRecurring', 'nextRecurringDate', 'recurringStartDate', 'recurringEndDate']),
      entryNumber: await generateJournalEntryNumber('RECURRING', 'GL'),
      entryType: 'RECURRING',
      entryDate: today,
      periodYear,
      periodMonth,
      isRecurring: false,
      status: post ? 'POSTED' : 'DRAFT',
      isPosted: post,
      postingDate: post ? today : undefined,
      postedBy: post ? parent.createdBy : undefined,
      approvalStatus: post ? 'APPROVED' : 'PENDING',
      createdBy: parent.createdBy
    });
    await entry.save();
    if (post) await applyAccountBalances(entry.lines);

    parent.nextRecurringDate = next;
    await parent.save();
    created.push(entry);
  }
  return created;
};

/**
 * Turns each due RecurringEntry schedule into a DRAFT journal entry (reference REC-<id>) and
 * advances its next run date. Custom cron schedules are not supported and are left untouched.
 */
export const processDueRecurringEntries = async () => {
  const today = new Date();
  const due = await RecurringEntry.find({
    isActive: true,
    frequency: { $ne: 'custom' },
    nextRunDate: { $lte: today },
    $and: [
      { $or: [{ endDate: { $exists: false } }, { endDate: null }, { endDate: { $gte: today } }] },
      // Schedules that require approval run only once approved
      { $or: [{ approvalRequired: { $ne: true } }, { approvalStatus: 'approved' }] }
    ]
  });

  const processed = [];
  for (const schedule of due) {
    const next = calculateNextDate(today, schedule.frequency);
    try {
      const lines = schedule.entries.map(e => ({
        account: e.accountId,
        debit: Number(e.debit) || 0,
        credit: Number(e.credit) || 0,
        description: e.description
      }));
      const totalDebit = lines.reduce((sum, l) => sum + l.debit, 0);
      const totalCredit = lines.reduce((sum, l) => sum + l.credit, 0);
      if (lines.length === 0 || Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new Error('Lines are empty or do not balance');
      }

      const journalEntry = await JournalEntry.create({
        entryNumber: await generateJournalEntryNumber('RECURRING', 'GL'),
        entryType: 'RECURRING',
        status: 'DRAFT',
        entryDate: today,
        periodYear: today.getFullYear(),
        periodMonth: today.getMonth() + 1,
        description: `${schedule.name} - Auto-generated`,
        reference: `REC-${schedule._id}`,
        lines,
        totalDebit,
        totalCredit,
        createdBy: schedule.createdBy
      });

      schedule.lastRunDate = today;
      schedule.lastRunStatus = 'success';
      schedule.failureReason = undefined;
      if (next) schedule.nextRunDate = next;
      await schedule.save();
      processed.push({ recurringEntry: schedule._id, journalEntry: journalEntry._id });
    } catch (error: any) {
      // Recorded on the schedule and moved to the next slot so a broken schedule is not retried every hour
      logger.error('Recurring entry failed', { recurringEntryId: schedule._id, message: error?.message });
      schedule.lastRunDate = today;
      schedule.lastRunStatus = 'failed';
      schedule.failureReason = error?.message;
      if (next) schedule.nextRunDate = next;
      await schedule.save();
    }
  }
  return processed;
};

// Generate Recurring Invoices - Daily at 1 AM
export const scheduleRecurringInvoices = () => {
  cron.schedule('0 1 * * *', exclusive('recurring-invoices', 'day', async () => {
    const generated = await generateDueRecurringInvoices();
    logger.info('Recurring invoices generated', { count: generated.length });
  }), cronOptions());
};

// Generate Recurring Journal Entries - Daily at 2 AM
export const scheduleRecurringJournalEntries = () => {
  cron.schedule('0 2 * * *', exclusive('recurring-journal-entries-daily', 'day', async () => {
    const created = await generateDueRecurringJournalEntries();
    logger.info('Recurring journal entries generated', { count: created.length, posted: created.filter(e => e.isPosted).length });
  }), cronOptions());
};

// Process Reversing Entries - Daily at 3 AM: a DRAFT reversal for each posted accrual whose reversal date is reached
export const scheduleReversingEntries = () => {
  cron.schedule('0 3 * * *', exclusive('reversing-entries', 'day', async () => {
    const today = new Date();
    const entries = await JournalEntry.find({
      isReversing: true,
      status: 'POSTED',
      reversalDate: { $lte: today },
      reversedEntryId: null,
      originalEntryId: null
    });

    let reversed = 0;
    for (const entry of entries) {
      const reversingEntry = new JournalEntry({
        entryNumber: await generateJournalEntryNumber('REVERSING', 'GL'),
        entryType: 'REVERSING',
        status: 'DRAFT',
        entryDate: today,
        periodYear: today.getFullYear(),
        periodMonth: today.getMonth() + 1,
        description: `Auto-reversal of ${entry.entryNumber}`,
        lines: entry.lines.map(line => ({
          ...(line as any).toObject(),
          _id: undefined,
          debit: line.credit,
          credit: line.debit,
          description: `Auto-reversal: ${line.description || ''}`.trim()
        })),
        totalDebit: entry.totalCredit,
        totalCredit: entry.totalDebit,
        originalEntryId: entry._id,
        createdBy: entry.createdBy
      });
      await reversingEntry.save();

      // Marks the original so the next run does not reverse it again
      entry.reversedEntryId = reversingEntry._id as mongoose.Types.ObjectId;
      entry.reversalReason = 'Auto-reversal';
      await entry.save();
      reversed++;
    }
    logger.info('Reversing entries processed', { count: reversed });
  }), cronOptions());
};

// Apply Late Fees - Daily at 4 AM. Sets (never adds to) the fee, so re-running the same day is harmless.
export const scheduleLateFees = () => {
  cron.schedule('0 4 * * *', exclusive('late-fees', 'day', async () => {
    const overdueInvoices = await Invoice.find({
      status: { $in: OPEN_INVOICE_STATUSES },
      lateFeePercentage: { $gt: 0 },
      dueDate: { $lt: new Date() }
    });

    let applied = 0;
    for (const invoice of overdueInvoices) {
      const daysOverdue = Math.floor((Date.now() - invoice.dueDate.getTime()) / DAY_MS) - (invoice.gracePeriodDays || 0);
      if (daysOverdue > 0) {
        const lateFee = (invoice.totalAmount * invoice.lateFeePercentage! / 100) * daysOverdue;
        if (invoice.lateFeeAmount !== lateFee) {
          invoice.lateFeeAmount = lateFee;
          await invoice.save();
          applied++;
        }
      }
    }
    logger.info('Late fees applied', { count: applied });
  }), cronOptions());
};

// Send Invoice Reminders - Daily at 9 AM: re-sends open invoices due within 7 days (at most every 3 days)
export const scheduleInvoiceReminders = () => {
  cron.schedule('0 9 * * *', exclusive('invoice-reminders', 'day', async () => {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      logger.info('Invoice reminders skipped: SMTP is not configured');
      return;
    }
    const today = new Date();
    const invoices = await Invoice.find({
      status: { $in: OPEN_INVOICE_STATUSES },
      partyEmail: { $nin: [null, ''] },
      dueDate: { $lte: new Date(today.getTime() + 7 * DAY_MS), $gte: today },
      $or: [
        { lastReminderDate: null },
        { lastReminderDate: { $lt: new Date(today.getTime() - 3 * DAY_MS) } }
      ]
    });

    let sent = 0;
    for (const invoice of invoices) {
      try {
        await emailService.sendInvoice(invoice.toObject());
        invoice.remindersSent = (invoice.remindersSent || 0) + 1;
        invoice.lastReminderDate = new Date();
        await invoice.save();
        sent++;
      } catch (error: any) {
        logger.error('Invoice reminder failed', { invoiceId: invoice._id, message: error?.message });
      }
    }
    logger.info('Invoice reminders sent', { sent, due: invoices.length });
  }), cronOptions());
};

// Scheduled Allocation Rules - Daily at 5 AM. Rules carry no amount to allocate, so they are run
// manually (POST /api/journal-enhanced/allocate/:ruleId); this job only reports rules that are due.
export const scheduleAllocationRules = () => {
  cron.schedule('0 5 * * *', exclusive('allocation-rules', 'day', async () => {
    const due = await AllocationRule.countDocuments({
      isActive: true,
      frequency: { $ne: 'manual' },
      $or: [{ nextRunDate: { $lte: new Date() } }, { nextRunDate: null }]
    });
    if (due > 0) {
      logger.warn('Allocation rules are due but are not executed automatically; apply them manually', { due });
    }
  }), cronOptions());
};

// Initialize all schedulers
export const initializeSchedulers = () => {
  scheduleRecurringInvoices();
  scheduleRecurringJournalEntries();
  scheduleReversingEntries();
  scheduleLateFees();
  scheduleInvoiceReminders();
  scheduleAllocationRules();
};
