import { Request, Response } from 'express';
import { Invoice } from '../models/Finance';
import { generateInvoiceNumber } from '../utils/journalNumberGenerator';
import { generateDueRecurringInvoices } from '../utils/recurringJobsScheduler';
import { isSelfApproval } from '../middleware/financePermission.middleware';
import emailService from '../services/emailService';

const OPEN_INVOICE_STATUSES = ['SENT', 'VIEWED', 'PARTIALLY_PAID', 'OVERDUE'];
const smtpConfigured = () => Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);

// Fields that describe one issued document and must not be copied onto a new one.
const freshInvoiceFields = (source: any) => {
  const {
    _id, invoiceNumber, createdAt, updatedAt, approvedBy, approvedAt, approvalWorkflow, journalEntryId,
    payments, paidDate, sentDate, viewedDate, eInvoiceIRN, eInvoiceAckNo, eInvoiceAckDate, eInvoiceQRCode,
    remindersSent, lastReminderDate, dunningLevel, ...rest
  } = source;
  return rest;
};

// Recurring Invoice Generation (same routine as the daily scheduler)
export const generateRecurringInvoices = async (req: Request, res: Response) => {
  try {
    const generated = await generateDueRecurringInvoices(req.user._id);
    res.json({ success: true, count: generated.length, data: generated });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Partial Payment
export const addPayment = async (req: Request, res: Response) => {
  try {
    const { method, reference, notes } = req.body;
    const amount = Number(req.body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ success: false, message: 'amount must be a positive number' });
    }
    if (!method) {
      return res.status(400).json({ success: false, message: 'method is required' });
    }

    const invoice = await Invoice.findById(req.params.id);

    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    if (['DRAFT', 'CANCELLED', 'PAID'].includes(invoice.status)) {
      return res.status(400).json({ success: false, message: `Cannot record a payment on a ${invoice.status} invoice` });
    }
    const balance = invoice.totalAmount - (invoice.paidAmount || 0);
    if (amount > balance + 0.005) {
      return res.status(400).json({ success: false, message: `Payment exceeds the outstanding balance of ${balance.toFixed(2)}` });
    }

    invoice.payments.push({
      date: new Date(),
      amount,
      currency: 'INR',
      exchangeRate: 1,
      amountInBaseCurrency: amount,
      paymentMethod: method,
      reference: reference || '',
      notes
    });
    invoice.paidAmount = (invoice.paidAmount || 0) + amount;
    invoice.balanceAmount = invoice.totalAmount - invoice.paidAmount;
    invoice.status = invoice.balanceAmount <= 0.005 ? 'PAID' : 'PARTIALLY_PAID';
    if (invoice.status === 'PAID') invoice.paidDate = new Date();
    await invoice.save();

    res.json({ success: true, data: invoice });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Invoice Aging Report
export const getAgingReport = async (req: Request, res: Response) => {
  try {
    const invoices = await Invoice.find({ status: { $in: OPEN_INVOICE_STATUSES } })
      .select('dueDate totalAmount paidAmount')
      .lean();
    
    const aging = {
      current: 0,
      '1-30': 0,
      '31-60': 0,
      '61-90': 0,
      '90+': 0
    };

    invoices.forEach(inv => {
      const days = Math.floor((Date.now() - inv.dueDate.getTime()) / (1000 * 60 * 60 * 24));
      const balance = inv.totalAmount - (inv.paidAmount || 0);
      
      if (days <= 0) aging.current += balance;
      else if (days <= 30) aging['1-30'] += balance;
      else if (days <= 60) aging['31-60'] += balance;
      else if (days <= 90) aging['61-90'] += balance;
      else aging['90+'] += balance;
    });

    res.json({ success: true, data: aging });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Auto-create Sales Voucher: needs a debtors / sales / output-tax account mapping, which does not exist yet
export const createVoucherFromInvoice = async (req: Request, res: Response) => {
  try {
    const invoice = await Invoice.findById(req.params.id).select('_id').lean();
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    res.status(501).json({
      success: false,
      code: 'INVOICE_VOUCHER_NOT_CONFIGURED',
      message: 'Automatic sales vouchers need a debtors, sales and output-tax account mapping, which is not configured'
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// E-Invoice Generation (GST India): a real IRN can only come from the IRP through a GSP integration
export const generateEInvoice = async (req: Request, res: Response) => {
  try {
    const invoice = await Invoice.findById(req.params.id).select('_id').lean();
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }
    res.status(501).json({
      success: false,
      code: 'EINVOICE_NOT_CONFIGURED',
      message: 'E-invoicing is not configured: generating an IRN requires a GSP/IRP integration'
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Convert Proforma to Invoice
export const convertProformaToInvoice = async (req: Request, res: Response) => {
  try {
    const proforma = await Invoice.findById(req.params.id);
    if (!proforma) {
      return res.status(404).json({ success: false, message: 'Proforma not found' });
    }

    const source = proforma.toObject();
    const invoice = new Invoice({
      ...freshInvoiceFields(source),
      invoiceNumber: await generateInvoiceNumber(source.invoiceType === 'PURCHASE' ? 'PURCHASE' : 'SALES'),
      linkedInvoiceId: proforma._id,
      status: 'DRAFT',
      approvalStatus: 'PENDING',
      invoiceDate: new Date(),
      paidAmount: 0,
      balanceAmount: source.totalAmount,
      createdBy: req.user._id
    });

    await invoice.save();

    res.json({ success: true, data: invoice });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Email Invoice
export const emailInvoice = async (req: Request, res: Response) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    if (!smtpConfigured()) {
      return res.status(501).json({ success: false, code: 'EMAIL_NOT_CONFIGURED', message: 'Email is not configured on this server' });
    }
    if (!invoice.partyEmail) {
      return res.status(400).json({ success: false, message: 'Invoice has no party email' });
    }

    await emailService.sendInvoice(invoice.toObject());
    invoice.sentDate = new Date();
    if (['DRAFT', 'APPROVED'].includes(invoice.status)) invoice.status = 'SENT';
    await invoice.save();

    res.json({ success: true, message: 'Invoice emailed successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Send Reminder
export const sendReminder = async (req: Request, res: Response) => {
  try {
    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    // No reminder email template exists, so nothing is sent and no reminder is recorded
    res.status(501).json({
      success: false,
      code: 'REMINDER_EMAIL_NOT_CONFIGURED',
      message: 'Payment reminder emails are not configured'
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Dispute Invoice
export const disputeInvoice = async (req: Request, res: Response) => {
  try {
    const { reason, amount } = req.body;
    const invoice = await Invoice.findById(req.params.id);
    
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    // Add dispute info to notes
    invoice.notes = `DISPUTED: ${reason}. Amount: ${amount}. Date: ${new Date().toISOString()}`;
    await invoice.save();

    res.json({ success: true, data: invoice });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Approve Invoice
export const approveInvoice = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const invoice = await Invoice.findById(req.params.id);
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' });
    }

    if (isSelfApproval(req.user, invoice.createdBy)) {
      return res.status(403).json({ success: false, message: 'You cannot approve an invoice you created' });
    }
    if (invoice.approvalStatus === 'APPROVED') {
      return res.status(400).json({ success: false, message: 'Invoice is already approved' });
    }

    invoice.approvalStatus = 'APPROVED';
    if (['DRAFT', 'PENDING_APPROVAL'].includes(invoice.status)) invoice.status = 'APPROVED';
    invoice.approvalWorkflow.push({
      level: 1,
      approverId: req.user._id,
      status: 'APPROVED',
      date: new Date(),
      comments: req.body?.comments
    });
    await invoice.save();

    res.json({ success: true, data: invoice });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
