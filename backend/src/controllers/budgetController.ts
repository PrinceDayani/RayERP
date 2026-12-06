import { Request, Response } from 'express';
import Budget from '../models/Budget';
import Project from '../models/Project';
import { emitBudgetCreated, emitBudgetUpdated, emitBudgetDeleted, emitBudgetApproved, emitBudgetRejected } from '../utils/budgetSocketEvents';
import { logger } from '../utils/logger';
import { logActivity } from '../utils/activityLogger';
import { isSelfApproval } from '../middleware/financePermission.middleware';
import Employee from '../modules/hr/employees/Employee';
import Department from '../modules/hr/departments/Department';

// Server-side audit entry for budget approval decisions
const recordBudgetDecision = (req: Request, budget: any, action: 'approve' | 'reject', comments?: string) =>
  logActivity({
    userId: req.user._id,
    userName: req.user.name,
    action,
    resource: budget.budgetName || budget.projectName || 'Budget',
    resourceType: 'budget',
    resourceId: budget._id,
    details: `${action === 'approve' ? 'Approved' : 'Rejected'} budget${comments ? `: ${comments}` : ''}`,
    metadata: { status: budget.status, totalBudget: budget.totalBudget },
    category: 'data'
  });

export const createBudget = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // Permission to create is enforced by the route (budgets.create, role or department).
    // The creator's department is recorded when they have an Employee record; a missing one is fine.
    let createdByDepartment = undefined;
    const employee = await Employee.findOne({ user: req.user._id }).select('department').lean();
    if (employee?.department) {
      const department = await Department.findOne({ name: employee.department }).select('_id').lean();
      createdByDepartment = department?._id;
    }

    // Status, approvals, spend and authorship are server-owned; new budgets start as drafts
    const {
      _id, status, approvals, createdBy, createdByDepartment: _dept, actualSpent, remainingBudget,
      utilizationPercentage, ...fields
    } = req.body;
    const budgetData: Record<string, any> = {
      ...fields,
      status: 'draft',
      createdBy: req.user._id,
      createdByDepartment
    };

    // Validate: Budget must have project OR department (except special budgets)
    if (budgetData.budgetType !== 'special') {
      if (!budgetData.projectId && !budgetData.departmentId) {
        return res.status(400).json({ 
          success: false, 
          message: 'Budget must be assigned to either a Project or Department' 
        });
      }
    }

    // Validate project exists if projectId is provided
    if (budgetData.projectId) {
      const project = await Project.findById(budgetData.projectId);
      if (!project) {
        return res.status(404).json({ success: false, message: 'Project not found' });
      }
      budgetData.projectName = project.name;
    }

    // Validate department exists if departmentId is provided
    if (budgetData.departmentId) {
      const dept = await Department.findById(budgetData.departmentId);
      if (!dept) {
        return res.status(404).json({ success: false, message: 'Department not found' });
      }
      budgetData.departmentName = dept.name;
    }

    const budget = new Budget(budgetData);
    await budget.save();

    emitBudgetCreated(budget._id.toString());

    res.status(201).json({
      success: true,
      data: budget,
      message: 'Budget created successfully'
    });
  } catch (error: any) {
    logger.error('Budget creation error', { message: error?.message });
    res.status(400).json({
      success: false, 
      message: error.message,
      errors: error.errors ? Object.keys(error.errors).map(key => ({
        field: key,
        message: error.errors[key].message
      })) : undefined
    });
  }
};

export const getBudgets = async (req: Request, res: Response) => {
  try {
    const { 
      projectId, 
      budgetType, 
      status, 
      fiscalYear,
    } = req.query;
    const page = Math.max(parseInt(String(req.query.page), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || 10, 1), 100);

    const filter: any = {};
    if (projectId) filter.projectId = projectId;
    if (budgetType) filter.budgetType = budgetType;
    if (status) filter.status = status;
    if (fiscalYear) filter.fiscalYear = Number(fiscalYear);

    const skip = (Number(page) - 1) * Number(limit);

    const [budgets, total] = await Promise.all([
      Budget.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      Budget.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: budgets,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getBudgetById = async (req: Request, res: Response) => {
  try {
    const budget = await Budget.findById(req.params.id);

    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    res.json({ success: true, data: budget });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateBudget = async (req: Request, res: Response) => {
  try {
    const budget = await Budget.findById(req.params.id);
    
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    // Prevent modification of approved budgets
    if (budget.status === 'approved' && req.body.status !== 'closed') {
      return res.status(400).json({ 
        success: false, 
        message: 'Cannot modify approved budget. Please create a new version.' 
      });
    }

    // Approval state moves only through submit / approve / reject; an edit may at most close the budget
    const { _id, status, approvals, createdBy, createdByDepartment, actualSpent, remainingBudget, utilizationPercentage, ...fields } = req.body;
    if (status !== undefined && status !== budget.status && status !== 'closed') {
      return res.status(400).json({ success: false, message: 'Use the submit, approve or reject actions to change budget status' });
    }
    Object.assign(budget, fields);
    if (status === 'closed') budget.status = 'closed';
    await budget.save();

    emitBudgetUpdated(budget._id.toString());

    res.json({
      success: true,
      data: budget,
      message: 'Budget updated successfully'
    });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const requestBudgetDeletion = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const budget = await Budget.findById(req.params.id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    // Only draft budgets can be deleted
    if (budget.status !== 'draft') {
      return res.status(400).json({ 
        success: false, 
        message: 'Only draft budgets can be deleted' 
      });
    }

    // Mark for deletion approval
    budget.deleteApprovalStatus = 'pending';
    budget.deleteRequestedBy = new (require('mongoose').Types.ObjectId)(req.user.id);
    budget.deleteRequestedAt = new Date();
    await budget.save();

    res.json({
      success: true,
      message: 'Budget deletion request submitted for Director approval',
      data: budget
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const approveBudgetDeletion = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const budget = await Budget.findById(req.params.id);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    if (budget.deleteApprovalStatus !== 'pending') {
      return res.status(400).json({ 
        success: false, 
        message: 'No pending deletion request for this budget' 
      });
    }

    await Budget.findByIdAndDelete(req.params.id);

    emitBudgetDeleted(req.params.id);

    res.json({
      success: true,
      message: 'Budget deleted successfully'
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteBudget = requestBudgetDeletion;

export const approveBudget = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // budgets.approve (role or department permission) is enforced by the route
    const { comments } = req.body;
    const budget = await Budget.findById(req.params.id);
    
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }
    if (isSelfApproval(req.user, budget.createdBy)) {
      return res.status(403).json({ success: false, message: 'You cannot approve a budget you created' });
    }
    if (budget.status === 'approved') {
      return res.status(400).json({ success: false, message: 'Budget is already approved' });
    }

    const userId = req.user._id;

    // Find the current approval level
    const currentApproval = budget.approvals?.find(
      approval => approval.userId?.toString() === String(userId) && approval.status === 'pending'
    );

    if (currentApproval) {
      // Update existing approval
      currentApproval.status = 'approved';
      currentApproval.approvedAt = new Date();
      currentApproval.comments = comments;

      // Check if all approvals are complete
      const allApproved = budget.approvals.every(approval => approval.status === 'approved');
      
      if (allApproved) {
        budget.status = 'approved';
      }
    } else {
      // No approval workflow, add new approval record and approve directly
      budget.approvals = budget.approvals || [];
      budget.approvals.push({
        userId: userId,
        userName: req.user.name || req.user.email,
        status: 'approved',
        approvedAt: new Date(),
        comments
      } as any);
      budget.status = 'approved';
    }

    await budget.save();
    await recordBudgetDecision(req, budget, 'approve', comments);

    emitBudgetApproved(budget._id.toString());

    res.json({
      success: true,
      data: budget,
      message: 'Budget approved successfully'
    });
  } catch (error: any) {
    logger.error('Approve budget error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const rejectBudget = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { comments } = req.body;
    const budget = await Budget.findById(req.params.id);
    
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }
    if (isSelfApproval(req.user, budget.createdBy)) {
      return res.status(403).json({ success: false, message: 'You cannot reject a budget you created' });
    }

    const userId = req.user._id;

    // Find the current approval level
    const currentApproval = budget.approvals?.find(
      approval => approval.userId?.toString() === String(userId) && approval.status === 'pending'
    );

    if (currentApproval) {
      // Update existing approval
      currentApproval.status = 'rejected';
      currentApproval.approvedAt = new Date();
      currentApproval.comments = comments;
    } else {
      // No approval workflow, add new approval record
      budget.approvals = budget.approvals || [];
      budget.approvals.push({
        userId: userId,
        userName: req.user.name || req.user.email,
        status: 'rejected',
        approvedAt: new Date(),
        comments
      } as any);
    }

    budget.status = 'rejected';

    await budget.save();
    await recordBudgetDecision(req, budget, 'reject', comments);

    emitBudgetRejected(budget._id.toString());

    res.json({
      success: true,
      data: budget,
      message: 'Budget rejected'
    });
  } catch (error: any) {
    logger.error('Reject budget error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getBudgetSummary = async (req: Request, res: Response) => {
  try {
    const { projectId, fiscalYear } = req.query;
    const filter: any = {};
    if (projectId) filter.projectId = projectId;
    if (fiscalYear) filter.fiscalYear = Number(fiscalYear);

    const budgets = await Budget.find(filter);

    const summary = {
      totalBudgets: budgets.length,
      totalBudgetAmount: budgets.reduce((sum, b) => sum + b.totalBudget, 0),
      totalSpent: budgets.reduce((sum, b) => sum + b.actualSpent, 0),
      totalRemaining: budgets.reduce((sum, b) => sum + b.remainingBudget, 0),
      averageUtilization: budgets.length > 0 
        ? budgets.reduce((sum, b) => sum + b.utilizationPercentage, 0) / budgets.length 
        : 0,
      statusBreakdown: budgets.reduce((acc: any, budget) => {
        acc[budget.status] = (acc[budget.status] || 0) + 1;
        return acc;
      }, {}),
      categoryBreakdown: budgets.reduce((acc: any, budget) => {
        budget.categories.forEach(cat => {
          if (!acc[cat.type]) {
            acc[cat.type] = { allocated: 0, spent: 0, count: 0 };
          }
          acc[cat.type].allocated += cat.allocatedAmount;
          acc[cat.type].spent += cat.spentAmount;
          acc[cat.type].count += 1;
        });
        return acc;
      }, {})
    };

    res.json({
      success: true,
      data: summary
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const updateBudgetSpending = async (req: Request, res: Response) => {
  try {
    const { categoryName, amount } = req.body;
    const budget = await Budget.findById(req.params.id);
    
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    const category = budget.categories.find(cat => cat.name === categoryName);
    if (!category) {
      return res.status(404).json({ success: false, message: 'Category not found' });
    }

    category.spentAmount += amount;
    await budget.save();

    res.json({
      success: true,
      data: budget,
      message: 'Budget spending updated'
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const allocateBudget = async (req: Request, res: Response) => {
  try {
    const { categoryName, allocatedAmount } = req.body;
    const budget = await Budget.findById(req.params.id);
    
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    if (budget.status !== 'approved') {
      return res.status(400).json({ 
        success: false, 
        message: 'Only approved budgets can be allocated' 
      });
    }

    const category = budget.categories.find(cat => cat.name === categoryName);
    if (category) {
      category.allocatedAmount = allocatedAmount;
    } else {
      budget.categories.push({
        name: categoryName,
        type: req.body.categoryType || 'overhead',
        allocatedAmount,
        spentAmount: 0,
        items: []
      } as any);
    }

    await budget.save();

    res.json({
      success: true,
      data: budget,
      message: 'Budget allocated successfully'
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const trackBudgetUtilization = async (req: Request, res: Response) => {
  try {
    const budget = await Budget.findById(req.params.id);
    
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    const tracking = {
      budgetId: budget._id,
      projectName: budget.projectName,
      fiscalYear: budget.fiscalYear,
      fiscalPeriod: budget.fiscalPeriod,
      totalBudget: budget.totalBudget,
      actualSpent: budget.actualSpent,
      remainingBudget: budget.remainingBudget,
      utilizationPercentage: budget.utilizationPercentage,
      status: budget.status,
      budgetStatus: budget.actualSpent > budget.totalBudget ? 'over' : 
                    budget.utilizationPercentage > 90 ? 'warning' : 'on-track',
      categoryBreakdown: budget.categories.map(cat => ({
        name: cat.name,
        type: cat.type,
        allocated: cat.allocatedAmount,
        spent: cat.spentAmount,
        remaining: cat.allocatedAmount - cat.spentAmount,
        utilization: cat.allocatedAmount > 0 ? 
          ((cat.spentAmount / cat.allocatedAmount) * 100).toFixed(2) : 0
      })),
      alerts: [
        ...(budget.utilizationPercentage > 90 ? [{
          type: 'warning',
          message: 'Budget utilization exceeds 90%'
        }] : []),
        ...(budget.actualSpent > budget.totalBudget ? [{
          type: 'critical',
          message: 'Budget exceeded'
        }] : [])
      ]
    };

    res.json({
      success: true,
      data: tracking
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export default {
  createBudget,
  getBudgets,
  getBudgetById,
  updateBudget,
  deleteBudget,
  approveBudget,
  rejectBudget,
  getBudgetSummary,
  updateBudgetSpending,
  allocateBudget,
  trackBudgetUtilization,
  requestBudgetDeletion,
  approveBudgetDeletion
};