import express from 'express';
import {
  createPayment,
  createInvoice,
  getFinanceById,
  getFinances,
  updateFinance,
  deleteFinance,
  allocatePayment,
  approveFinance,
  markInvoicePaid,
  getFinanceAnalytics,
  getCashFlow,
  getOverdueInvoices,
  getUnallocatedPayments,
  bulkDeleteFinance,
  bulkApproveFinance,
  downloadFinancePDF,
  sendFinanceEmail,
  duplicateInvoice,
} from '../controllers/financeController';
import { getInvoiceAnalytics } from '../controllers/invoiceAnalyticsController';
import { protect } from '../middleware/auth.middleware';
import { requirePermission, requireAnyPermission } from '../middleware/rbac.middleware';

const router = express.Router();

// Apply authentication to all routes
router.use(protect);

// Analytics and reports (must come before /:id)
router.get('/analytics', getFinanceAnalytics);
router.get('/invoices/analytics', getInvoiceAnalytics);
router.get('/cashflow', getCashFlow);
router.get('/overdue', getOverdueInvoices);
router.get('/unallocated', getUnallocatedPayments);

// Bulk operations; the controller checks the delete / approve permission for each record type
router.post('/bulk-delete', requireAnyPermission(['payments.delete', 'invoices.delete']), bulkDeleteFinance);
router.post('/bulk-approve', requireAnyPermission(['payments.approve', 'invoices.approve']), bulkApproveFinance);

// Create payment or invoice
router.post('/payments', requirePermission('payments.create'), createPayment);
router.post('/invoices', requirePermission('invoices.create'), createInvoice);

// Specialized operations for payments
router.patch('/payments/:id/approve', requirePermission('payments.approve'), approveFinance);
router.post('/payments/:id/send', requirePermission('payments.view'), sendFinanceEmail);
router.get('/payments/:id/pdf', downloadFinancePDF);
// Read / update / delete one payment
router.get('/payments/:id', requirePermission('payments.view'), getFinanceById);
router.put('/payments/:id', requirePermission('payments.edit'), updateFinance);
router.patch('/payments/:id', requirePermission('payments.edit'), updateFinance);
router.delete('/payments/:id', requirePermission('payments.delete'), deleteFinance);

// Specialized operations for invoices
router.patch('/invoices/:id/approve', requirePermission('invoices.approve'), approveFinance);
router.patch('/invoices/:id/mark-paid', requirePermission('invoices.edit'), markInvoicePaid);
router.post('/invoices/:id/send', requirePermission('invoices.send'), sendFinanceEmail);
router.post('/invoices/:id/duplicate', requirePermission('invoices.create'), duplicateInvoice);
router.get('/invoices/:id/pdf', downloadFinancePDF);
// Read / update / delete one invoice
router.get('/invoices/:id', requirePermission('invoices.view'), getFinanceById);
router.put('/invoices/:id', requirePermission('invoices.edit'), updateFinance);
router.patch('/invoices/:id', requirePermission('invoices.edit'), updateFinance);
router.delete('/invoices/:id', requirePermission('invoices.delete'), deleteFinance);

// Generic operations; type-specific permissions are checked in the controller
router.post('/allocate', requirePermission('payments.edit'), allocatePayment);
router.patch('/:id/approve', requireAnyPermission(['payments.approve', 'invoices.approve']), approveFinance);
router.get('/:id/pdf', downloadFinancePDF);
router.post('/:id/send-email', requireAnyPermission(['invoices.send', 'payments.view']), sendFinanceEmail);
router.post('/:id/duplicate', requirePermission('invoices.create'), duplicateInvoice);

// CRUD operations (must come last)
router.get('/:id', getFinanceById);
router.get('/', getFinances);
router.patch('/:id', requireAnyPermission(['payments.edit', 'invoices.edit']), updateFinance);
router.delete('/:id', requireAnyPermission(['payments.delete', 'invoices.delete']), deleteFinance);

export default router;
