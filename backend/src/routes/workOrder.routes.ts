import express from 'express';
import { protect } from '../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middleware/rbac.middleware';
import {
  createWorkOrder,
  getWorkOrdersByProject,
  getWorkOrderById,
  updateWorkOrder,
  submitWorkOrderForApproval,
  approveWorkOrder,
  rejectWorkOrder,
  issueWorkOrder,
  updateWorkOrderStatus,
  recordWorkOrderPayment,
  getWorkOrderAnalytics
} from '../controllers/workOrderController';

const router = express.Router();

const view = requirePermission('projects.view');
const manage = requireAnyPermission(['subcontract.manage', 'projects.edit']);
const approve = requireAnyPermission(['workorders.approve', 'projects.edit']);

router.post('/', protect, manage, createWorkOrder);
router.get('/project/:projectId', protect, view, getWorkOrdersByProject);
router.get('/project/:projectId/analytics', protect, view, getWorkOrderAnalytics);
router.get('/:id', protect, view, getWorkOrderById);
router.put('/:id', protect, manage, updateWorkOrder);
router.post('/:id/submit', protect, manage, submitWorkOrderForApproval);
router.post('/:id/approve', protect, approve, approveWorkOrder);
router.post('/:id/reject', protect, approve, rejectWorkOrder);
router.post('/:id/issue', protect, manage, issueWorkOrder);
router.patch('/:id/status', protect, manage, updateWorkOrderStatus);
// Pays the subcontractor (on account, as an advance, or against an approved bill) and posts it to the ledger
router.post('/:id/payments', protect, requirePermission('subcontract.approve'), recordWorkOrderPayment);

export default router;
