// src/controllers/financeController.ts
import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Finance, { Payment as PaymentModel, Invoice as InvoiceModel } from '../models/Finance';
import JournalEntry from '../models/JournalEntry';
import Account from '../models/ChartOfAccount';
import { logger } from '../utils/logger';
import { generateInvoiceNumber, generatePaymentNumber } from '../utils/journalNumberGenerator';
import { hasPermission, isRoot } from '../utils/effectivePermissions';
import { isSelfApproval } from '../middleware/financePermission.middleware';
import { getCompanyName, getOrganizationSettings } from '../modules/organization/profile/profileService';
import emailService from '../services/emailService';

// Permission prefix per record type: payments.* for payments, invoices.* for invoices.
const permissionFor = (type: string, action: string) => `${type === 'payment' ? 'payments' : 'invoices'}.${action}`;

// Server-owned fields a client may never set through create or update.
const PROTECTED_FIELDS = [
  '_id', 'type', 'createdBy', 'updatedBy', 'approvedBy', 'approvedAt', 'approvalStatus', 'approvalWorkflow',
  'journalEntryId', 'cancelledBy', 'eInvoiceIRN', 'eInvoiceAckNo', 'eInvoiceAckDate', 'eInvoiceQRCode',
  'createdAt', 'updatedAt'
];
// Statuses a record may be created with; approval happens only through the approve endpoints.
const CREATABLE_STATUSES = ['DRAFT', 'PENDING_APPROVAL'];

const stripProtected = (body: any): Record<string, any> => {
  const data: Record<string, any> = {};
  for (const [key, value] of Object.entries(body || {})) {
    if (!PROTECTED_FIELDS.includes(key) && !key.startsWith('$')) data[key] = value;
  }
  return data;
};

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const invoiceNumberType = (invoiceType: unknown) => (invoiceType === 'PURCHASE' ? 'PURCHASE' : 'SALES');

// Cache implementation
interface CacheEntry<T> {
  data: T;
  timestamp: number;
}

const cache = new Map<string, CacheEntry<any>>();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

const getFromCache = <T>(key: string): T | null => {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > CACHE_TTL) {
    cache.delete(key);
    return null;
  }
  return entry.data;
};

const setCache = <T>(key: string, data: T): void => {
  cache.set(key, { data, timestamp: Date.now() });
};

const clearCache = (pattern?: string): void => {
  if (!pattern) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.includes(pattern)) cache.delete(key);
  }
};

/**
 * Create a new Payment record with full validation and journal entry creation
 */
export const createPayment = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });

    const body = stripProtected(req.body);
    if (body.status !== undefined && !CREATABLE_STATUSES.includes(body.status)) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: `status must be one of: ${CREATABLE_STATUSES.join(', ')}` });
    }

    // Payment numbers are always issued by the server; any client value is ignored
    const paymentData: Record<string, any> = {
      ...body,
      type: 'payment',
      paymentNumber: await generatePaymentNumber(session),
      createdBy: req.user._id,
      paymentDate: body.paymentDate || new Date(),
    };

    // Validate allocations if provided
    if (paymentData.allocations?.length) {
      let totalAllocated = 0;
      for (const alloc of paymentData.allocations) {
        const invoice = await InvoiceModel.findById(alloc.invoiceId).session(session);
        if (!invoice) throw new Error(`Invoice ${alloc.invoiceId} not found`);
        if (invoice.balanceAmount < alloc.amount) {
          throw new Error(`Allocation amount exceeds invoice balance for ${invoice.invoiceNumber}`);
        }
        totalAllocated += alloc.amount;
      }
      paymentData.allocatedAmount = totalAllocated;
      paymentData.unappliedAmount = paymentData.totalAmount - totalAllocated;
    }

    const payment = await PaymentModel.create([paymentData], { session });

    clearCache('finance');
    clearCache('analytics');

    // Update invoice paid amounts
    if (paymentData.allocations?.length) {
      for (const alloc of paymentData.allocations) {
        const invoice = await InvoiceModel.findById(alloc.invoiceId).session(session);
        if (invoice) {
          invoice.paidAmount = (invoice.paidAmount || 0) + alloc.amount;
          invoice.balanceAmount = invoice.totalAmount - invoice.paidAmount;
          if (invoice.balanceAmount <= 0) invoice.status = 'PAID';
          else if (invoice.paidAmount > 0) invoice.status = 'PARTIALLY_PAID';
          await invoice.save({ session });
        }
      }
    }

    // Create journal entry if approved
    if (payment[0].approvalStatus === 'APPROVED') {
      const accountMap: Record<string, string> = {
        CASH: 'Cash',
        BANK_TRANSFER: 'Bank',
        CHEQUE: 'Bank',
        UPI: 'Bank',
        CARD: 'Bank',
        NEFT: 'Bank',
        RTGS: 'Bank',
        WALLET: 'E-Wallet',
      };

      const cashAccount = await Account.findOne({ name: accountMap[payment[0].paymentMethod] || 'Cash' }).session(session);
      const receivableAccount = await Account.findOne({ name: 'Accounts Receivable' }).session(session);

      if (cashAccount && receivableAccount) {
        const je = new JournalEntry({
          date: payment[0].paymentDate,
          description: `Payment received: ${payment[0].paymentNumber}`,
          entries: [
            { account: cashAccount._id, debit: payment[0].baseAmount, credit: 0, description: `${payment[0].paymentMethod} payment` },
            { account: receivableAccount._id, debit: 0, credit: payment[0].baseAmount, description: 'Accounts receivable' },
          ],
          totalDebit: payment[0].baseAmount,
          totalCredit: payment[0].baseAmount,
          status: 'POSTED',
          createdBy: req.user.id,
        });
        await je.save({ session });
        payment[0].journalEntryId = je._id as mongoose.Types.ObjectId;
        await payment[0].save({ session });
      }
    }

    await session.commitTransaction();
    res.status(201).json({ success: true, data: payment[0] });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(400).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

/**
 * Create a new Invoice record with full validation
 */
export const createInvoice = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });

    const body = stripProtected(req.body);
    if (body.status !== undefined && !CREATABLE_STATUSES.includes(body.status)) {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: `status must be one of: ${CREATABLE_STATUSES.join(', ')}` });
    }

    const invoiceData = {
      ...body,
      type: 'invoice',
      invoiceNumber: body.invoiceNumber || await generateInvoiceNumber(invoiceNumberType(body.invoiceType), session),
      createdBy: req.user._id,
      invoiceDate: body.invoiceDate || new Date(),
      paidAmount: 0,
      balanceAmount: body.totalAmount,
    };

    const invoice = await InvoiceModel.create([invoiceData], { session });
    
    clearCache('finance');
    clearCache('analytics');
    
    await session.commitTransaction();
    res.status(201).json({ success: true, data: invoice[0] });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(400).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

/**
 * Get a finance record (payment or invoice) by ID with populated references
 */
export const getFinanceById = async (req: Request, res: Response) => {
  try {
    const cacheKey = `finance:${req.params.id}`;
    const cached = getFromCache(cacheKey);
    if (cached) return res.json({ success: true, data: cached, cached: true });

    const finance = await Finance.findById(req.params.id)
      .populate('customerId vendorId createdBy')
      .lean();
    if (!finance) return res.status(404).json({ success: false, message: 'Record not found' });
    
    setCache(cacheKey, finance);
    res.json({ success: true, data: finance });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * List finance records with optional filters
 */
export const getFinances = async (req: Request, res: Response) => {
  try {
    const page = Math.max(parseInt(String(req.query.page), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || 10, 1), 100);
    const type = req.query.type ? String(req.query.type) : '';
    const status = req.query.status ? String(req.query.status) : '';
    const search = req.query.search ? escapeRegex(String(req.query.search)) : '';
    const cacheKey = `finances:${page}:${limit}:${type}:${status}:${search}`;
    const cached = getFromCache(cacheKey);
    if (cached) return res.json({ success: true, ...cached as any, cached: true });

    const filter: any = {};
    if (type) filter.type = type;
    if (status) filter.status = status;
    if (search) {
      filter.$or = [
        { partyName: { $regex: search, $options: 'i' } },
        { paymentNumber: { $regex: search, $options: 'i' } },
        { invoiceNumber: { $regex: search, $options: 'i' } },
      ];
    }

    const records = await Finance.find(filter)
      .populate('customerId vendorId createdBy')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(Number(limit))
      .lean();
    const total = await Finance.countDocuments(filter);
    
    const result = { success: true, data: records, pagination: { page, limit, total } };
    setCache(cacheKey, result);
    res.json(result);
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Update a finance record (partial)
 */
export const updateFinance = async (req: Request, res: Response) => {
  try {
    const existing = await Finance.findById(req.params.id).select('type').lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Record not found' });
    if (!(await hasPermission(req.user, permissionFor(existing.type, 'edit')))) {
      return res.status(403).json({ success: false, message: `Insufficient permissions: ${permissionFor(existing.type, 'edit')} required` });
    }

    const body = stripProtected(req.body);
    // Document numbers are fixed once issued
    delete body.paymentNumber;
    delete body.invoiceNumber;
    if (body.status === 'APPROVED') {
      return res.status(400).json({ success: false, message: 'Use the approve endpoint to approve a record' });
    }

    // Update through the discriminator model so type-specific fields (line items, payment method) apply
    const Model: any = existing.type === 'invoice' ? InvoiceModel : PaymentModel;
    const updated = await Model.findByIdAndUpdate(
      req.params.id,
      { ...body, updatedBy: req.user._id },
      { new: true, runValidators: true }
    ).lean();
    if (!updated) return res.status(404).json({ success: false, message: 'Record not found' });

    clearCache('finance');
    clearCache('analytics');
    
    res.json({ success: true, data: updated });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Delete a finance record
 */
export const deleteFinance = async (req: Request, res: Response) => {
  try {
    const existing = await Finance.findById(req.params.id).select('type').lean();
    if (!existing) return res.status(404).json({ success: false, message: 'Record not found' });
    if (!(await hasPermission(req.user, permissionFor(existing.type, 'delete')))) {
      return res.status(403).json({ success: false, message: `Insufficient permissions: ${permissionFor(existing.type, 'delete')} required` });
    }

    const deleted = await Finance.findByIdAndDelete(req.params.id).lean();
    if (!deleted) return res.status(404).json({ success: false, message: 'Record not found' });
    
    clearCache('finance');
    clearCache('analytics');
    
    res.json({ success: true, message: 'Record deleted' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Allocate a payment to one or more invoices
 * Creates journal entries for partial/full payments
 */
export const allocatePayment = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });
    const { paymentId, allocations } = req.body; // allocations: [{ invoiceId, amount }]
    const payment = await PaymentModel.findById(paymentId).session(session);
    if (!payment) throw new Error('Payment not found');

    const revenueAccount = await Account.findOne({ name: 'Sales Revenue' }).session(session);
    const receivableAccount = await Account.findOne({ name: 'Accounts Receivable' }).session(session);

    let totalAllocated = 0;
    for (const alloc of allocations) {
      const invoice = await InvoiceModel.findById(alloc.invoiceId).session(session);
      if (!invoice) throw new Error(`Invoice ${alloc.invoiceId} not found`);
      if (invoice.balanceAmount < alloc.amount) {
        throw new Error(`Allocation exceeds invoice balance for ${invoice.invoiceNumber}`);
      }

      // Add allocation to payment
      payment.allocations.push({
        invoiceId: invoice._id,
        invoiceNumber: invoice.invoiceNumber,
        amount: alloc.amount,
        allocationDate: new Date(),
      });

      // Update invoice
      const previousPaidAmount = invoice.paidAmount || 0;
      invoice.paidAmount = previousPaidAmount + alloc.amount;
      invoice.balanceAmount = invoice.totalAmount - invoice.paidAmount;
      
      const newStatus = invoice.balanceAmount <= 0 ? 'PAID' : 'PARTIALLY_PAID';
      const statusChanged = invoice.status !== newStatus;
      invoice.status = newStatus;
      
      if (newStatus === 'PAID') invoice.paidDate = new Date();

      // Create journal entry for partial/full payment (only if status changed to PARTIALLY_PAID or PAID)
      if (statusChanged && revenueAccount && receivableAccount && !invoice.journalEntryId) {
        const je = new JournalEntry({
          date: new Date(),
          description: `${newStatus === 'PAID' ? 'Full' : 'Partial'} payment for invoice: ${invoice.invoiceNumber}`,
          reference: `${invoice.invoiceNumber}-${payment.paymentNumber}`,
          entries: [
            { account: receivableAccount._id, debit: alloc.amount, credit: 0, description: 'Accounts receivable' },
            { account: revenueAccount._id, debit: 0, credit: alloc.amount, description: 'Sales revenue' },
          ],
          totalDebit: alloc.amount,
          totalCredit: alloc.amount,
          status: 'POSTED',
          createdBy: req.user.id,
        });
        await je.save({ session });
        invoice.journalEntryId = je._id as mongoose.Types.ObjectId;
      }

      await invoice.save({ session });
      totalAllocated += alloc.amount;
    }

    payment.allocatedAmount = (payment.allocatedAmount || 0) + totalAllocated;
    payment.unappliedAmount = payment.totalAmount - payment.allocatedAmount;
    await payment.save({ session });

    await session.commitTransaction();
    res.json({ success: true, data: payment });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(400).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

/**
 * Approve a payment or invoice - moves to APPROVED status
 * For payments: DRAFT/PENDING_APPROVAL → APPROVED (creates journal entry)
 * For invoices: DRAFT/PENDING_APPROVAL → APPROVED (no journal entry yet)
 */
export const approveFinance = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });
    
    const finance = await Finance.findById(req.params.id).session(session) as any;
    if (!finance) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Record not found' });
    }

    const approvePermission = permissionFor(finance.type, 'approve');
    if (!(await hasPermission(req.user, approvePermission))) {
      await session.abortTransaction();
      return res.status(403).json({ success: false, message: `Insufficient permissions: ${approvePermission} required` });
    }
    if (isSelfApproval(req.user, finance.createdBy)) {
      await session.abortTransaction();
      return res.status(403).json({ success: false, message: 'You cannot approve a record you created' });
    }
    if (finance.approvalStatus === 'APPROVED') {
      await session.abortTransaction();
      return res.status(400).json({ success: false, message: 'Record is already approved' });
    }

    finance.approvalStatus = 'APPROVED';
    finance.approvedBy = req.user._id;
    finance.approvedAt = new Date();
    finance.status = 'APPROVED';

    // Create journal entry ONLY for payments when approved
    if (finance.type === 'payment' && !finance.journalEntryId) {
      const accountMap: Record<string, string> = {
        CASH: 'Cash', BANK_TRANSFER: 'Bank', CHEQUE: 'Bank', UPI: 'Bank',
        CARD: 'Bank', NEFT: 'Bank', RTGS: 'Bank', WALLET: 'E-Wallet',
      };

      const cashAccount = await Account.findOne({ name: accountMap[(finance as any).paymentMethod] || 'Cash' }).session(session);
      const receivableAccount = await Account.findOne({ name: 'Accounts Receivable' }).session(session);

      if (cashAccount && receivableAccount) {
        const je = new JournalEntry({
          date: (finance as any).paymentDate || new Date(),
          description: `Payment received: ${(finance as any).paymentNumber}`,
          reference: (finance as any).paymentNumber,
          entries: [
            { account: cashAccount._id, debit: finance.baseAmount, credit: 0, description: `${(finance as any).paymentMethod} payment` },
            { account: receivableAccount._id, debit: 0, credit: finance.baseAmount, description: 'Accounts receivable' },
          ],
          totalDebit: finance.baseAmount,
          totalCredit: finance.baseAmount,
          status: 'POSTED',
          createdBy: req.user.id,
        });
        await je.save({ session });
        finance.journalEntryId = je._id;
      }
    }

    await finance.save({ session });
    await session.commitTransaction();
    res.json({ success: true, data: finance });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

/**
 * Mark invoice as PAID - creates journal entry
 * Invoice: SENT/VIEWED/PARTIALLY_PAID → PAID (creates journal entry)
 */
export const markInvoicePaid = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();
  session.startTransaction();
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });
    
    const invoice = await InvoiceModel.findById(req.params.id).session(session) as any;
    if (!invoice) {
      await session.abortTransaction();
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    invoice.status = 'PAID';
    invoice.paidAmount = invoice.totalAmount;
    invoice.balanceAmount = 0;
    invoice.paidDate = new Date();

    // Create journal entry for invoice payment
    if (!invoice.journalEntryId) {
      const revenueAccount = await Account.findOne({ name: 'Sales Revenue' }).session(session);
      const receivableAccount = await Account.findOne({ name: 'Accounts Receivable' }).session(session);

      if (revenueAccount && receivableAccount) {
        const je = new JournalEntry({
          date: invoice.paidDate,
          description: `Invoice paid: ${invoice.invoiceNumber}`,
          reference: invoice.invoiceNumber,
          entries: [
            { account: receivableAccount._id, debit: invoice.baseAmount, credit: 0, description: 'Accounts receivable' },
            { account: revenueAccount._id, debit: 0, credit: invoice.baseAmount, description: 'Sales revenue' },
          ],
          totalDebit: invoice.baseAmount,
          totalCredit: invoice.baseAmount,
          status: 'POSTED',
          createdBy: req.user.id,
        });
        await je.save({ session });
        invoice.journalEntryId = je._id;
      }
    }

    await invoice.save({ session });
    await session.commitTransaction();
    res.json({ success: true, data: invoice });
  } catch (error: any) {
    await session.abortTransaction();
    res.status(500).json({ success: false, message: error.message });
  } finally {
    session.endSession();
  }
};

/**
 * Get analytics for finance records
 */
export const getFinanceAnalytics = async (req: Request, res: Response) => {
  try {
    const cacheKey = 'analytics:finance';
    const cached = getFromCache(cacheKey);
    if (cached) return res.json({ success: true, ...cached as any, cached: true });

    const sixMonthsAgo = new Date();
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

    const [metrics, revenueData, statusBreakdown, paymentMethods] = await Promise.all([
      Finance.aggregate([
        {
          $facet: {
            total: [
              { $match: { type: 'invoice' } },
              { $group: { _id: null, revenue: { $sum: { $ifNull: ['$totalAmount', 0] } }, count: { $sum: 1 } } }
            ],
            overdue: [
              { $match: { type: 'invoice', status: { $in: ['SENT', 'VIEWED', 'PARTIALLY_PAID'] }, dueDate: { $lt: new Date() } } },
              { $group: { _id: null, amount: { $sum: { $ifNull: ['$balanceAmount', '$totalAmount'] } }, count: { $sum: 1 } } }
            ],
            avgPaymentTime: [
              { $match: { type: 'invoice', status: 'PAID', updatedAt: { $exists: true }, invoiceDate: { $exists: true } } },
              { $project: { days: { $divide: [{ $subtract: ['$updatedAt', '$invoiceDate'] }, 86400000] } } },
              { $group: { _id: null, avg: { $avg: '$days' } } }
            ]
          }
        }
      ]),
      Finance.aggregate([
        { $match: { type: 'invoice', invoiceDate: { $gte: sixMonthsAgo, $exists: true } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$invoiceDate' } }, revenue: { $sum: { $ifNull: ['$totalAmount', 0] } }, payments: { $sum: { $ifNull: ['$paidAmount', 0] } } } },
        { $sort: { _id: 1 } },
        { $project: { month: '$_id', revenue: 1, payments: 1, _id: 0 } }
      ]),
      Finance.aggregate([
        { $match: { type: 'invoice' } },
        { $group: { _id: '$status', value: { $sum: 1 } } },
        { $project: { name: '$_id', value: 1, color: { $switch: { branches: [{ case: { $eq: ['$_id', 'PAID'] }, then: '#10b981' }, { case: { $eq: ['$_id', 'SENT'] }, then: '#3b82f6' }, { case: { $eq: ['$_id', 'PARTIALLY_PAID'] }, then: '#f59e0b' }, { case: { $eq: ['$_id', 'OVERDUE'] }, then: '#ef4444' }], default: '#8b5cf6' } }, _id: 0 } }
      ]),
      Finance.aggregate([
        { $match: { type: 'payment', paymentMethod: { $exists: true } } },
        { $group: { _id: '$paymentMethod', value: { $sum: { $ifNull: ['$totalAmount', 0] } } } },
        { $project: { name: { $ifNull: ['$_id', 'Other'] }, value: 1, _id: 0 } }
      ])
    ]);

    const result = metrics[0] || { total: [], overdue: [], avgPaymentTime: [] };
    const response = {
      success: true,
      data: {
        metrics: {
          totalRevenue: result.total[0]?.revenue || 0,
          totalInvoices: result.total[0]?.count || 0,
          totalPayments: result.total[0]?.count || 0,
          overdueAmount: result.overdue[0]?.amount || 0,
          overdueCount: result.overdue[0]?.count || 0,
          avgPaymentTime: Math.round(result.avgPaymentTime[0]?.avg || 0)
        },
        revenueData: revenueData || [],
        statusBreakdown: statusBreakdown || [],
        paymentMethods: paymentMethods || []
      }
    };
    
    setCache(cacheKey, response);
    res.json(response);
  } catch (error: any) {
    logger.error('Finance analytics error', { message: error?.message });
    res.json({
      success: true,
      data: {
        metrics: { totalRevenue: 0, totalInvoices: 0, totalPayments: 0, overdueAmount: 0, overdueCount: 0, avgPaymentTime: 0 },
        revenueData: [],
        statusBreakdown: [],
        paymentMethods: []
      }
    });
  }
};

/**
 * Get cash flow data
 */
export const getCashFlow = async (req: Request, res: Response) => {
  try {
    const { startDate, endDate, groupBy = 'day' } = req.query as any;
    const filter: any = { type: 'payment', status: { $in: ['APPROVED', 'COMPLETED'] } };
    if (startDate && endDate) {
      filter.paymentDate = { $gte: new Date(startDate), $lte: new Date(endDate) };
    }

    const groupFormat: Record<string, any> = {
      day: { $dateToString: { format: '%Y-%m-%d', date: '$paymentDate' } },
      week: { $dateToString: { format: '%Y-W%V', date: '$paymentDate' } },
      month: { $dateToString: { format: '%Y-%m', date: '$paymentDate' } },
    };

    const cashFlow = await Finance.aggregate([
      { $match: filter },
      {
        $group: {
          _id: groupFormat[groupBy] || groupFormat.day,
          totalInflow: { $sum: '$baseAmount' },
          count: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json({ success: true, data: cashFlow });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get overdue invoices
 */
export const getOverdueInvoices = async (req: Request, res: Response) => {
  try {
    const { limit = 50 } = req.query as any;
    const overdueInvoices = await InvoiceModel.find({
      status: { $in: ['SENT', 'VIEWED', 'PARTIALLY_PAID'] },
      dueDate: { $lt: new Date() },
      balanceAmount: { $gt: 0 },
    })
      .sort({ dueDate: 1 })
      .limit(Number(limit))
      .lean();

    res.json({ success: true, data: overdueInvoices, count: overdueInvoices.length });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Get unallocated payments
 */
export const getUnallocatedPayments = async (req: Request, res: Response) => {
  try {
    const { customerId, limit = 50 } = req.query as any;
    const filter: any = { type: 'payment', unappliedAmount: { $gt: 0 }, status: { $in: ['APPROVED', 'COMPLETED'] } };
    if (customerId) filter.customerId = customerId;

    const unallocatedPayments = await PaymentModel.find(filter)
      .sort({ paymentDate: -1 })
      .limit(Number(limit))
      .lean();

    res.json({ success: true, data: unallocatedPayments, count: unallocatedPayments.length });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Bulk delete finance records
 */
export const bulkDeleteFinance = async (req: Request, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });
    const { ids } = req.body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide record IDs to delete' });
    }
    if (!ids.every((id: unknown) => mongoose.Types.ObjectId.isValid(String(id)))) {
      return res.status(400).json({ success: false, message: 'Invalid record ID' });
    }

    // Every record type in the batch needs its own delete permission
    const types: string[] = await Finance.distinct('type', { _id: { $in: ids } });
    for (const type of types) {
      if (!(await hasPermission(req.user, permissionFor(type, 'delete')))) {
        return res.status(403).json({ success: false, message: `Insufficient permissions: ${permissionFor(type, 'delete')} required` });
      }
    }

    const result = await Finance.deleteMany({ _id: { $in: ids } });
    res.json({ success: true, message: `${result.deletedCount} records deleted`, deletedCount: result.deletedCount });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Bulk approve finance records
 */
export const bulkApproveFinance = async (req: Request, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });
    const { ids } = req.body;

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide record IDs to approve' });
    }
    if (!ids.every((id: unknown) => mongoose.Types.ObjectId.isValid(String(id)))) {
      return res.status(400).json({ success: false, message: 'Invalid record ID' });
    }

    const types: string[] = await Finance.distinct('type', { _id: { $in: ids } });
    for (const type of types) {
      if (!(await hasPermission(req.user, permissionFor(type, 'approve')))) {
        return res.status(403).json({ success: false, message: `Insufficient permissions: ${permissionFor(type, 'approve')} required` });
      }
    }
    if (!isRoot(req.user)) {
      const ownCount = await Finance.countDocuments({ _id: { $in: ids }, createdBy: req.user._id });
      if (ownCount > 0) {
        return res.status(403).json({ success: false, message: `You cannot approve records you created (${ownCount} in this batch)` });
      }
    }

    const result = await Finance.updateMany(
      { _id: { $in: ids }, approvalStatus: { $ne: 'APPROVED' } },
      {
        $set: {
          approvalStatus: 'APPROVED',
          status: 'APPROVED',
          approvedBy: req.user._id,
          approvedAt: new Date(),
        },
      }
    );

    res.json({ success: true, message: `${result.modifiedCount} records approved`, modifiedCount: result.modifiedCount });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Download invoice/payment as PDF
 */
export const downloadFinancePDF = async (req: Request, res: Response) => {
  try {
    const record = await Finance.findById(req.params.id)
      .populate('customerId', 'name email address')
      .populate('vendorId', 'name email address')
      .lean() as any;

    if (!record) return res.status(404).json({ success: false, message: 'Record not found' });

    // Company block from the organisation profile; empty lines are skipped rather than invented
    const org = await getOrganizationSettings();
    const companyName = await getCompanyName();
    const address = org.address || {};
    const companyLines = [
      companyName,
      [address.line1, address.line2].filter(Boolean).join(', '),
      [address.city, address.state, address.postalCode].filter(Boolean).join(', '),
      org.email,
      org.gstin ? `GSTIN: ${org.gstin}` : ''
    ].filter(Boolean) as string[];

    const PDFDocument = require('pdfkit');
    const doc = new PDFDocument({ margin: 50 });

    // Set response headers
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${record.type}-${req.params.id}.pdf"`);

    // Pipe PDF to response
    doc.pipe(res);

    // Header
    doc.fontSize(20).text(record.type === 'invoice' ? 'INVOICE' : 'PAYMENT RECEIPT', { align: 'center' });
    doc.moveDown();

    // Company Info (left side)
    doc.fontSize(10);
    companyLines.forEach((line, index) => doc.text(line, 50, 100 + index * 15));

    // Invoice/Payment Info (right side)
    const isInvoice = record.type === 'invoice';
    doc.text(`${isInvoice ? 'Invoice' : 'Payment'} #: ${(record as any).invoiceNumber || (record as any).paymentNumber}`, 400, 100);
    doc.text(`Date: ${new Date((record as any).invoiceDate || (record as any).paymentDate || record.createdAt).toLocaleDateString()}`, 400, 115);

    if (isInvoice && (record as any).dueDate) {
      doc.text(`Due Date: ${new Date((record as any).dueDate).toLocaleDateString()}`, 400, 130);
    }

    doc.text(`Status: ${record.status}`, 400, isInvoice ? 145 : 130);

    // Bill To / Customer Info
    doc.moveDown(3);
    doc.fontSize(12).text('Bill To:', 50);
    doc.fontSize(10);
    const customer = (record as any).customerId || (record as any).vendorId;
    if (customer) {
      doc.text(customer.name || 'N/A', 50);
      doc.text(customer.email || '', 50);
      if (customer.address) doc.text(customer.address, 50);
    }

    // Line Items Table (for invoices)
    if (isInvoice && (record as any).lineItems && (record as any).lineItems.length > 0) {
      doc.moveDown(2);

      // Table header
      const tableTop = doc.y;
      doc.fontSize(10).font('Helvetica-Bold');
      doc.text('Description', 50, tableTop);
      doc.text('Qty', 300, tableTop);
      doc.text('Price', 350, tableTop);
      doc.text('Tax %', 420, tableTop);
      doc.text('Amount', 480, tableTop, { align: 'right', width: 100 });

      doc.font('Helvetica');
      let yPosition = tableTop + 20;

      (record as any).lineItems.forEach((item: any) => {
        doc.text(item.description || '', 50, yPosition, { width: 240 });
        doc.text(item.quantity || '', 300, yPosition);
        doc.text(`${record.currency || 'INR'} ${(item.unitPrice || item.rate || 0).toFixed(2)}`, 350, yPosition);
        doc.text(`${item.taxRate || item.gstRate || 0}%`, 420, yPosition);
        doc.text(`${record.currency || 'INR'} ${(item.amount || item.total || 0).toFixed(2)}`, 480, yPosition, { align: 'right', width: 100 });
        yPosition += 25;
      });

      // Totals
      yPosition += 10;
      doc.moveTo(350, yPosition).lineTo(580, yPosition).stroke();
      yPosition += 10;

      doc.text('Subtotal:', 400, yPosition);
      doc.text(`${record.currency || 'INR'} ${((record as any).subtotal || 0).toFixed(2)}`, 480, yPosition, { align: 'right', width: 100 });
      yPosition += 15;

      doc.text('Tax:', 400, yPosition);
      doc.text(`${record.currency || 'INR'} ${((record as any).totalTax || 0).toFixed(2)}`, 480, yPosition, { align: 'right', width: 100 });
      yPosition += 15;

      if ((record as any).discount && (record as any).discount > 0) {
        doc.text('Discount:', 400, yPosition);
        doc.text(`-${record.currency || 'INR'} ${(record as any).discount.toFixed(2)}`, 480, yPosition, { align: 'right', width: 100 });
        yPosition += 15;
      }

      doc.font('Helvetica-Bold');
      doc.fontSize(12);
      doc.text('Total:', 400, yPosition);
      doc.text(`${record.currency || 'INR'} ${(record.totalAmount || 0).toFixed(2)}`, 480, yPosition, { align: 'right', width: 100 });

      if (isInvoice) {
        yPosition += 20;
        doc.fontSize(10);
        doc.text('Paid:', 400, yPosition);
        doc.text(`${record.currency || 'INR'} ${((record as any).paidAmount || 0).toFixed(2)}`, 480, yPosition, { align: 'right', width: 100 });
        yPosition += 15;

        doc.text('Balance Due:', 400, yPosition);
        doc.text(`${record.currency || 'INR'} ${((record as any).balanceAmount || record.totalAmount).toFixed(2)}`, 480, yPosition, { align: 'right', width: 100 });
      }
    } else {
      // For payments without line items
      doc.moveDown(2);
      doc.fontSize(14).font('Helvetica-Bold');
      doc.text('Amount:', 50);
      doc.text(`${record.currency || 'INR'} ${(record.totalAmount || 0).toFixed(2)}`, 200);
    }

    // Notes
    if (record.notes) {
      doc.moveDown(4);
      doc.fontSize(10).font('Helvetica-Bold');
      doc.text('Notes:', 50);
      doc.font('Helvetica');
      doc.text(record.notes, 50, doc.y, { width: 500 });
    }

    // Footer
    doc.fontSize(8).text('Thank you for your business!', 50, 700, { align: 'center', width: 500 });

    // Finalize PDF
    doc.end();
  } catch (error: any) {
    logger.error('PDF generation error', { message: error?.message });
    res.status(500).json({ success: false, message: `PDF generation failed: ${error.message}` });
  }
};

/**
 * Send invoice/payment via email
 */
export const sendFinanceEmail = async (req: Request, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });
    const record = await Finance.findById(req.params.id).lean() as any;

    if (!record) return res.status(404).json({ success: false, message: 'Record not found' });

    if (record.type !== 'invoice') {
      return res.status(501).json({ success: false, code: 'EMAIL_NOT_SUPPORTED', message: 'Emailing payment receipts is not available' });
    }
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
      return res.status(501).json({ success: false, code: 'EMAIL_NOT_CONFIGURED', message: 'Email is not configured on this server' });
    }

    const recipient = String(req.body.to || req.body.email || record.partyEmail || '').trim();
    if (!recipient) {
      return res.status(400).json({ success: false, message: 'Recipient email is required' });
    }

    await emailService.sendInvoice({ ...record, partyEmail: recipient });
    res.json({ success: true, message: `Email sent to ${recipient}` });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

/**
 * Duplicate an invoice
 */
export const duplicateInvoice = async (req: Request, res: Response) => {
  try {
    if (!req.user) return res.status(401).json({ success: false, message: 'Authentication required' });
    const original = await Finance.findById(req.params.id).lean();

    if (!original || original.type !== 'invoice') {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    // Copy the commercial content only: payment, approval, posting and e-invoice state start fresh
    const {
      _id, invoiceNumber, createdAt, updatedAt, approvedBy, approvedAt, approvalWorkflow, journalEntryId,
      payments, paidDate, sentDate, viewedDate, eInvoiceIRN, eInvoiceAckNo, eInvoiceAckDate, eInvoiceQRCode,
      cancelledBy, cancellationReason, cancellationDate, remindersSent, lastReminderDate, dunningLevel,
      ...invoiceData
    } = original as any;
    const now = new Date();

    const duplicate = await InvoiceModel.create({
      ...invoiceData,
      invoiceNumber: await generateInvoiceNumber(invoiceNumberType(invoiceData.invoiceType)),
      status: 'DRAFT',
      approvalStatus: 'PENDING',
      invoiceDate: now,
      paidAmount: 0,
      balanceAmount: invoiceData.totalAmount,
      createdBy: req.user._id,
    });

    res.json({ success: true, data: duplicate, message: 'Invoice duplicated successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
