import { Request, Response } from 'express';
import BudgetApprovalWorkflow from '../models/BudgetApprovalWorkflow';
import Budget from '../models/Budget';
import { isAdmin, isRoot } from '../utils/effectivePermissions';
import { isSelfApproval } from '../middleware/financePermission.middleware';

// Who may decide each level. Every level needs budgets.approve (enforced by the route);
// levels above the first also need an administrator (Root, wildcard or role level >= 80).
const ADMIN_AUTHORITY = 'administrator';
const canDecideLevel = async (user: any, level: { level: number; requiredRole?: string }) =>
  level.level <= 1 && level.requiredRole !== ADMIN_AUTHORITY ? true : isAdmin(user);

/** Returns an error message when the user may not decide this level, else null. */
const checkDecisionAuthority = async (user: any, budgetId: string, level: any): Promise<string | null> => {
  if (!(await canDecideLevel(user, level))) {
    return 'This approval level requires an administrator';
  }
  const budget = await Budget.findById(budgetId).select('createdBy').lean();
  if (budget && isSelfApproval(user, budget.createdBy)) {
    return 'You cannot decide approval of a budget you created';
  }
  return null;
};

// Create approval workflow for budget
export const createApprovalWorkflow = async (req: Request, res: Response) => {
  try {
    const { budgetId, totalBudget } = req.body;
    
    const budget = await Budget.findById(budgetId);
    if (!budget) {
      return res.status(404).json({ success: false, message: 'Budget not found' });
    }

    // Determine approval levels based on amount
    // requiredRole records the authority needed: the budgets.approve permission, or an administrator
    const levels = [];
    if (totalBudget < 100000) {
      levels.push({ level: 1, name: 'Budget Approver', requiredRole: 'budgets.approve', amountThreshold: 100000, approvers: [], status: 'pending' });
    } else if (totalBudget < 500000) {
      levels.push(
        { level: 1, name: 'Budget Approver', requiredRole: 'budgets.approve', amountThreshold: 100000, approvers: [], status: 'pending' },
        { level: 2, name: 'Administrator Approval', requiredRole: ADMIN_AUTHORITY, amountThreshold: 500000, approvers: [], status: 'pending' }
      );
    } else {
      levels.push(
        { level: 1, name: 'Budget Approver', requiredRole: 'budgets.approve', amountThreshold: 100000, approvers: [], status: 'pending' },
        { level: 2, name: 'Administrator Approval', requiredRole: ADMIN_AUTHORITY, amountThreshold: 500000, approvers: [], status: 'pending' },
        { level: 3, name: 'Final Administrator Approval', requiredRole: ADMIN_AUTHORITY, amountThreshold: 1000000, approvers: [], status: 'pending' }
      );
    }

    const workflow = new BudgetApprovalWorkflow({
      budgetId,
      totalLevels: levels.length,
      levels,
      autoApproveUnder: 100000,
      status: totalBudget < 100000 ? 'approved' : 'in-progress'
    });

    await workflow.save();

    // Auto-approve if under threshold
    if (totalBudget < 100000) {
      budget.status = 'approved';
      await budget.save();
    }

    res.status(201).json({ success: true, data: workflow });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

// Get workflow for budget
export const getWorkflow = async (req: Request, res: Response) => {
  try {
    const workflow = await BudgetApprovalWorkflow.findOne({ budgetId: req.params.budgetId })
      .populate('levels.approvedBy', 'name email');
    
    if (!workflow) {
      return res.status(404).json({ success: false, message: 'Workflow not found' });
    }

    res.json({ success: true, data: workflow });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Approve at specific level
export const approveLevel = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { budgetId, level } = req.params;
    const { comments } = req.body;

    const workflow = await BudgetApprovalWorkflow.findOne({ budgetId });
    if (!workflow) {
      return res.status(404).json({ success: false, message: 'Workflow not found' });
    }

    const currentLevel = workflow.levels.find(l => l.level === Number(level));
    if (!currentLevel) {
      return res.status(404).json({ success: false, message: 'Level not found' });
    }

    if (currentLevel.status !== 'pending') {
      return res.status(400).json({ success: false, message: 'Level already processed' });
    }
    if (workflow.status !== 'in-progress' || currentLevel.level !== workflow.currentLevel) {
      return res.status(400).json({ success: false, message: 'This level is not awaiting a decision' });
    }

    const decisionError = await checkDecisionAuthority(req.user, budgetId, currentLevel);
    if (decisionError) {
      return res.status(403).json({ success: false, message: decisionError });
    }

    // Update level
    currentLevel.status = 'approved';
    currentLevel.approvedBy = req.user._id;
    currentLevel.approvedAt = new Date();
    currentLevel.comments = comments;

    // Check if all levels approved
    const allApproved = workflow.levels.every(l => l.status === 'approved');
    
    if (allApproved) {
      workflow.status = 'approved';
      workflow.completedAt = new Date();
      
      // Update budget status
      const budget = await Budget.findById(budgetId);
      if (budget) {
        budget.status = 'approved';
        await budget.save();
      }
    } else {
      workflow.currentLevel = Number(level) + 1;
    }

    await workflow.save();

    res.json({ success: true, data: workflow, message: 'Level approved successfully' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Reject at specific level
export const rejectLevel = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { budgetId, level } = req.params;
    const { comments } = req.body;

    const workflow = await BudgetApprovalWorkflow.findOne({ budgetId });
    if (!workflow) {
      return res.status(404).json({ success: false, message: 'Workflow not found' });
    }

    const currentLevel = workflow.levels.find(l => l.level === Number(level));
    if (!currentLevel) {
      return res.status(404).json({ success: false, message: 'Level not found' });
    }
    if (workflow.status !== 'in-progress' || currentLevel.status !== 'pending' || currentLevel.level !== workflow.currentLevel) {
      return res.status(400).json({ success: false, message: 'This level is not awaiting a decision' });
    }

    const decisionError = await checkDecisionAuthority(req.user, budgetId, currentLevel);
    if (decisionError) {
      return res.status(403).json({ success: false, message: decisionError });
    }

    currentLevel.status = 'rejected';
    currentLevel.approvedBy = req.user._id;
    currentLevel.approvedAt = new Date();
    currentLevel.comments = comments;

    workflow.status = 'rejected';
    workflow.completedAt = new Date();

    await workflow.save();

    // Update budget status
    const budget = await Budget.findById(budgetId);
    if (budget) {
      budget.status = 'rejected';
      await budget.save();
    }

    res.json({ success: true, data: workflow, message: 'Level rejected' });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get pending approvals for user
export const getPendingApprovals = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // The route already requires budgets.approve; administrators can also decide the higher levels
    const admin = await isAdmin(req.user);
    const workflows = await BudgetApprovalWorkflow.find({ status: 'in-progress', 'levels.status': 'pending' })
      .populate('budgetId')
      .limit(100);

    const actionable = workflows.filter((workflow: any) => {
      const level = workflow.levels.find((l: any) => l.level === workflow.currentLevel && l.status === 'pending');
      if (!level) return false;
      if (!(admin || (level.level <= 1 && level.requiredRole !== ADMIN_AUTHORITY))) return false;
      return isRoot(req.user) || String(workflow.budgetId?.createdBy) !== String(req.user._id);
    });

    res.json({ success: true, data: actionable });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export default {
  createApprovalWorkflow,
  getWorkflow,
  approveLevel,
  rejectLevel,
  getPendingApprovals
};
