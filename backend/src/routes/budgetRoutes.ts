import express from 'express';
import {
  createBudget,
  getBudgets,
  getBudgetById,
  updateBudget,
  deleteBudget,
  approveBudget,
  rejectBudget,
  getBudgetSummary,
  allocateBudget,
  trackBudgetUtilization,
  requestBudgetDeletion,
  approveBudgetDeletion
} from '../controllers/budgetController';
import { sendToReview, returnToReview } from '../controllers/budgetReviewController';

// List endpoints return at most `limit` budgets (default 50, max 100), newest first, from `page`.
const listWindow = (req: any) => {
  const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || 50, 1), 100);
  const page = Math.max(parseInt(String(req.query.page), 10) || 1, 1);
  return { limit, skip: (page - 1) * limit };
};

// Alias existing functions for route compatibility
const getAllBudgets = getBudgets;
const submitForApproval = sendToReview;
const getPendingApprovals = async (req: any, res: any) => {
  try {
    const { limit, skip } = listWindow(req);
    const budgets = await require('../models/Budget').default.find({ status: 'pending' })
      .sort({ createdAt: -1 }).skip(skip).limit(limit);
    res.json({ success: true, data: budgets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
const getBudgetAnalytics = getBudgetSummary;
const getBudgetsByProject = async (req: any, res: any) => {
  try {
    const { limit, skip } = listWindow(req);
    const budgets = await require('../models/Budget').default.find({ projectId: req.params.projectId })
      .sort({ createdAt: -1 }).skip(skip).limit(limit);
    res.json({ success: true, data: budgets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
const getBudgetsByStatus = async (req: any, res: any) => {
  try {
    const { limit, skip } = listWindow(req);
    const budgets = await require('../models/Budget').default.find({ status: String(req.params.status) })
      .sort({ createdAt: -1 }).skip(skip).limit(limit);
    res.json({ success: true, data: budgets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
const getProjectBudgetsWithApprovals = async (req: any, res: any) => {
  try {
    // Extract projectId from parent route params
    const projectId = req.params.id;
    
    if (!projectId) {
      return res.status(400).json({ success: false, message: 'Project ID is required' });
    }

    // Find all budgets for this project
    const budgets = await require('../models/Budget').default.find({ projectId });
    
    // If no budgets found, return empty array
    if (!budgets || budgets.length === 0) {
      return res.json({ success: true, data: [] });
    }

    // Return the first budget (or all budgets if needed)
    res.json(budgets[0] || budgets);
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
const createMasterBudget = createBudget;
const getMasterBudgets = async (req: any, res: any) => {
  try {
    const { limit, skip } = listWindow(req);
    const budgets = await require('../models/Budget').default.find({ budgetType: 'master' })
      .sort({ createdAt: -1 }).skip(skip).limit(limit);
    res.json({ success: true, data: budgets });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
const getBudgetHierarchy = getBudgets;
const checkBudgets = getBudgetSummary;
const unapproveBudget = async (req: any, res: any) => {
  try {
    const budget = await require('../models/Budget').default.findByIdAndUpdate(
      req.params.id,
      { status: 'draft' },
      { new: true }
    );
    if (!budget) return res.status(404).json({ success: false, message: 'Budget not found' });
    res.json({ success: true, data: budget, message: 'Budget unapproved' });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};
const unrejectBudget = async (req: any, res: any) => {
  try {
    const budget = await require('../models/Budget').default.findByIdAndUpdate(
      req.params.id,
      { status: 'draft' },
      { new: true }
    );
    if (!budget) return res.status(404).json({ success: false, message: 'Budget not found' });
    res.json({ success: true, data: budget, message: 'Budget rejection removed' });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};
import { 
  canViewBudgets, 
  canCreateBudgets, 
  canEditBudgets, 
  canDeleteBudgets, 
  canApproveBudgets, 
  canAllocateBudgets, 
  canTrackBudgets 
} from '../middleware/budgetAuth';
import { getConsolidatedView, createMasterBudget as createMasterBudgetConsolidation } from '../controllers/budgetConsolidationController';
import { bulkRollover } from '../controllers/budgetRolloverController';
import { compareBudgets, compareByPeriod } from '../controllers/budgetComparisonController';

const router = express.Router({ mergeParams: true });
const { authenticateToken } = require('../middleware/auth.middleware');

// Apply authentication to all budget routes
router.use(authenticateToken);

// General budget routes (not project-specific) - specific routes BEFORE dynamic :id
router.get('/all', canViewBudgets, getAllBudgets);
router.get('/pending', canViewBudgets, getPendingApprovals);
router.get('/analytics', canTrackBudgets, getBudgetAnalytics);
router.get('/check', canTrackBudgets, checkBudgets);
router.get('/consolidation', canViewBudgets, getConsolidatedView);
router.post('/consolidation/master', canCreateBudgets, createMasterBudgetConsolidation);
router.post('/bulk-rollover', canCreateBudgets, bulkRollover);
router.post('/compare', canViewBudgets, compareBudgets);
router.post('/compare-period', canViewBudgets, compareByPeriod);
router.get('/project/:projectId', canViewBudgets, getBudgetsByProject);
router.get('/status/:status', canViewBudgets, getBudgetsByStatus);
router.post('/create', canCreateBudgets, createBudget);
// Master budget routes (before the dynamic /:id routes that would otherwise capture them)
router.post('/master', canCreateBudgets, createMasterBudget);
router.get('/master', canViewBudgets, getMasterBudgets);
router.get('/hierarchy', canViewBudgets, getBudgetHierarchy);
router.get('/:id', canViewBudgets, getBudgetById);
router.get('/:id/track', canTrackBudgets, trackBudgetUtilization);
router.put('/:id', canEditBudgets, updateBudget);
router.post('/:id/request-delete', canDeleteBudgets, requestBudgetDeletion);
router.delete('/:id/approve-delete', canApproveBudgets, approveBudgetDeletion);

// Approval routes
router.post('/:id/approve', canApproveBudgets, approveBudget);
router.post('/:id/reject', canApproveBudgets, rejectBudget);
router.post('/:id/unapprove', canApproveBudgets, unapproveBudget);
router.post('/:id/unreject', canApproveBudgets, unrejectBudget);
router.post('/:id/submit', canEditBudgets, submitForApproval);
// Put a pending or rejected budget back into review
router.post('/:id/return-to-review', canEditBudgets, returnToReview);
router.post('/:id/allocate', canAllocateBudgets, allocateBudget);

// Project budget routes - nested under projects/:id/budget
router.get('/', canViewBudgets, getProjectBudgetsWithApprovals);
router.get('/:budgetId', canViewBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, getBudgetById);
router.post('/', canCreateBudgets, (req, res, next) => {
  if (req.params.id && !req.body.projectId) {
    req.body.projectId = req.params.id;
  }
  next();
}, createBudget);
router.put('/:budgetId', canEditBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, updateBudget);
router.post('/:budgetId/request-delete', canDeleteBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, requestBudgetDeletion);
router.delete('/:budgetId/approve-delete', canApproveBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, approveBudgetDeletion);
router.post('/:budgetId/approve', canApproveBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, approveBudget);
router.post('/:budgetId/reject', canApproveBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, rejectBudget);
router.post('/:budgetId/unapprove', canApproveBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, unapproveBudget);
router.post('/:budgetId/unreject', canApproveBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, unrejectBudget);
router.post('/:budgetId/submit', canEditBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, submitForApproval);
router.post('/:budgetId/allocate', canAllocateBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, allocateBudget);
router.get('/:budgetId/track', canTrackBudgets, (req, res, next) => {
  req.params.id = req.params.budgetId;
  next();
}, trackBudgetUtilization);

export default router;