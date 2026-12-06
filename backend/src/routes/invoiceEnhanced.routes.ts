import express from 'express';
import * as invoiceEnhanced from '../controllers/invoiceEnhancedController';
import { protect } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';

const router = express.Router();

router.use(protect);

// Recurring Invoices
router.post('/recurring/generate', requirePermission('invoices.create'), invoiceEnhanced.generateRecurringInvoices);

// Partial Payments
router.post('/:id/payments', requirePermission('payments.create'), invoiceEnhanced.addPayment);

// Aging Report
router.get('/reports/aging', requirePermission('invoices.view'), invoiceEnhanced.getAgingReport);

// Voucher Integration (501 until an account mapping exists)
router.post('/:id/create-voucher', requirePermission('invoices.edit'), invoiceEnhanced.createVoucherFromInvoice);

// E-Invoice (501 until a GSP/IRP integration exists)
router.post('/:id/e-invoice', requirePermission('invoices.edit'), invoiceEnhanced.generateEInvoice);

// Proforma Conversion
router.post('/:id/convert-to-invoice', requirePermission('invoices.create'), invoiceEnhanced.convertProformaToInvoice);

// Email Automation
router.post('/:id/email', requirePermission('invoices.send'), invoiceEnhanced.emailInvoice);
router.post('/:id/reminder', requirePermission('invoices.send'), invoiceEnhanced.sendReminder);

// Disputes
router.post('/:id/dispute', requirePermission('invoices.edit'), invoiceEnhanced.disputeInvoice);

// Approval; the creator cannot approve their own invoice (Root excepted)
router.post('/:id/approve', requirePermission('invoices.approve'), invoiceEnhanced.approveInvoice);

export default router;
