import express from 'express';
import { protect } from '../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middleware/rbac.middleware';
import {
  getAllBOQs,
  createBOQ,
  getBOQsByProject,
  getBOQById,
  updateBOQItem,
  addBOQItem,
  deleteBOQItem,
  correctBOQItemActual,
  approveBOQ,
  activateBOQ,
  getVarianceAnalysis,
  getCostForecast,
  getMilestoneProgress,
  getCategoryBreakdownReport,
  getAuditTrail
} from '../controllers/boqController';

const router = express.Router();

const view = requirePermission('projects.view');
const edit = requirePermission('projects.edit');

router.get('/all', protect, view, getAllBOQs);
router.post('/', protect, edit, createBOQ);
router.get('/project/:projectId', protect, view, getBOQsByProject);
router.get('/:id', protect, view, getBOQById);
router.put('/:id/items/:itemId', protect, edit, updateBOQItem);
router.post('/:id/items', protect, edit, addBOQItem);
router.delete('/:id/items/:itemId', protect, edit, deleteBOQItem);
// Administrator correction of an item's executed (measured) quantity, recorded in the audit trail
router.post('/:id/items/:itemId/correct-actual', protect, edit, correctBOQItemActual);
router.post('/:id/approve', protect, requireAnyPermission(['boq.approve', 'projects.edit']), approveBOQ);
router.post('/:id/activate', protect, edit, activateBOQ);
router.get('/:id/variance', protect, view, getVarianceAnalysis);
router.get('/:id/forecast', protect, view, getCostForecast);
router.get('/:id/milestone/:milestoneId/progress', protect, view, getMilestoneProgress);
router.get('/:id/category-breakdown', protect, view, getCategoryBreakdownReport);
router.get('/:id/audit-trail', protect, view, getAuditTrail);

export default router;
