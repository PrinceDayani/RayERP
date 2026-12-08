import express from 'express';
import { protect } from '../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middleware/rbac.middleware';
import {
  getAllBillings,
  createMilestoneBilling,
  getBillingsByProject,
  getBillingById,
  updateBilling,
  submitForApproval,
  approveBilling,
  rejectBilling,
  generateInvoice,
  recordPayment,
  addPaymentSchedule,
  updatePaymentSchedule,
  getBillingAnalytics,
  reconcilePayment,
  getAuditTrail
} from '../controllers/billingController';

const router = express.Router();

const view = requirePermission('projects.view');
const edit = requirePermission('projects.edit');
const approve = requireAnyPermission(['billing.approve', 'projects.edit']);
// Invoicing and receipts post to the ledger
const money = requireAnyPermission(['billing.approve', 'rabills.manage']);

router.get('/all', protect, view, getAllBillings);
router.post('/', protect, edit, createMilestoneBilling);
router.get('/project/:projectId', protect, view, getBillingsByProject);
router.get('/project/:projectId/analytics', protect, view, getBillingAnalytics);
router.get('/:id', protect, view, getBillingById);
router.put('/:id', protect, edit, updateBilling);
router.post('/:id/submit', protect, edit, submitForApproval);
router.post('/:id/approve', protect, approve, approveBilling);
router.post('/:id/reject', protect, approve, rejectBilling);
// Numbers the invoice and posts Dr Receivables, Cr Contract Revenue
router.post('/:id/invoice', protect, money, generateInvoice);
// Records a receipt and posts Dr Bank, Cr Receivables
router.post('/:id/payment', protect, money, recordPayment);
router.post('/:id/payment/:paymentId/reconcile', protect, money, reconcilePayment);
router.post('/:id/schedules', protect, edit, addPaymentSchedule);
router.put('/:id/schedules/:scheduleId', protect, edit, updatePaymentSchedule);
router.get('/:id/audit-trail', protect, view, getAuditTrail);

export default router;
