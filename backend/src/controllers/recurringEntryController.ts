import { Request, Response } from 'express';
import { RecurringEntry } from '../models/RecurringEntry';
import { processDueRecurringEntries } from '../utils/recurringJobsScheduler';
import { logger } from '../utils/logger';

const calculateNextRunDate = (startDate: Date, frequency: string): Date => {
  const next = new Date(startDate);
  switch (frequency) {
    case 'daily': next.setDate(next.getDate() + 1); break;
    case 'weekly': next.setDate(next.getDate() + 7); break;
    case 'monthly': next.setMonth(next.getMonth() + 1); break;
    case 'quarterly': next.setMonth(next.getMonth() + 3); break;
    case 'yearly': next.setFullYear(next.getFullYear() + 1); break;
  }
  return next;
};

export const createRecurringEntry = async (req: Request, res: Response) => {
  try {
    const { name, description, frequency, startDate, endDate, entries } = req.body;
    const userId = (req as any).user?.id;

    if (!name || !frequency || !startDate || !entries || entries.length === 0) {
      return res.status(400).json({ success: false, message: 'Missing required fields' });
    }

    const totalDebit = entries.reduce((sum: number, e: any) => sum + Number(e.debit || 0), 0);
    const totalCredit = entries.reduce((sum: number, e: any) => sum + Number(e.credit || 0), 0);

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      return res.status(400).json({ success: false, message: 'Debits must equal credits' });
    }

    const nextRunDate = calculateNextRunDate(new Date(startDate), frequency);

    const recurringEntry = await RecurringEntry.create({
      name,
      description,
      frequency,
      startDate: new Date(startDate),
      endDate: endDate ? new Date(endDate) : undefined,
      nextRunDate,
      entries,
      createdBy: userId
    });

    res.status(201).json({ success: true, data: recurringEntry });
  } catch (error: any) {
    logger.error('Create recurring entry error:', error);
    res.status(500).json({ success: false, message: error.message || 'Error creating recurring entry' });
  }
};

export const getRecurringEntries = async (req: Request, res: Response) => {
  try {
    const { isActive } = req.query;
    const query: any = {};
    if (isActive !== undefined) query.isActive = isActive === 'true';

    const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || 50, 1), 100);
    const page = Math.max(parseInt(String(req.query.page), 10) || 1, 1);
    const entries = await RecurringEntry.find(query)
      .populate('entries.accountId', 'code name')
      .populate('createdBy', 'name email')
      .sort({ nextRunDate: 1 })
      .skip((page - 1) * limit)
      .limit(limit);

    res.json({ success: true, data: entries });
  } catch (error) {
    logger.error('Get recurring entries error:', error);
    res.status(500).json({ message: 'Error fetching recurring entries' });
  }
};

export const updateRecurringEntry = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    // Approval, run state, versioning and authorship are server-owned
    const {
      _id, createdBy, approvalStatus, lastRunDate, lastRunStatus, failureReason, retryCount,
      version, versionHistory, ...updates
    } = req.body;

    if (updates.entries) {
      const totalDebit = updates.entries.reduce((sum: number, e: any) => sum + e.debit, 0);
      const totalCredit = updates.entries.reduce((sum: number, e: any) => sum + e.credit, 0);

      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        return res.status(400).json({ message: 'Debits must equal credits' });
      }
    }

    const entry = await RecurringEntry.findByIdAndUpdate(id, updates, { new: true, runValidators: true })
      .populate('entries.accountId', 'code name');

    if (!entry) {
      return res.status(404).json({ message: 'Recurring entry not found' });
    }

    res.json({ success: true, data: entry });
  } catch (error) {
    logger.error('Update recurring entry error:', error);
    res.status(500).json({ message: 'Error updating recurring entry' });
  }
};

export const deleteRecurringEntry = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const entry = await RecurringEntry.findByIdAndDelete(id);

    if (!entry) {
      return res.status(404).json({ message: 'Recurring entry not found' });
    }

    res.json({ success: true, message: 'Recurring entry deleted' });
  } catch (error) {
    logger.error('Delete recurring entry error:', error);
    res.status(500).json({ message: 'Error deleting recurring entry' });
  }
};

export const processRecurringEntries = async (req: Request, res: Response) => {
  try {
    // Same routine as the hourly scheduler: due schedules become DRAFT journal entries
    const processed = await processDueRecurringEntries();
    res.json({ success: true, processed: processed.length, data: processed });
  } catch (error) {
    logger.error('Process recurring entries error:', error);
    res.status(500).json({ message: 'Error processing recurring entries' });
  }
};
