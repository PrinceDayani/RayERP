import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Expense from '../models/Expense';
import { isSelfApproval } from '../middleware/financePermission.middleware';

// Fields a client may set when creating an expense; status, approval and authorship are server-owned.
const CREATABLE_FIELDS = ['projectId', 'employeeId', 'employeeName', 'category', 'description', 'amount', 'expenseDate', 'receiptUrl', 'notes'];
const CREATABLE_STATUSES = ['draft', 'submitted'];
const DECISION_STATUSES = ['approved', 'rejected'];

export const createExpense = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const data: Record<string, unknown> = {};
    for (const field of CREATABLE_FIELDS) {
      if (req.body[field] !== undefined) data[field] = req.body[field];
    }
    if (req.body.status !== undefined) {
      if (!CREATABLE_STATUSES.includes(req.body.status)) {
        return res.status(400).json({ success: false, message: `status must be one of: ${CREATABLE_STATUSES.join(', ')}` });
      }
      data.status = req.body.status;
    }

    const expense = new Expense({
      ...data,
      createdBy: req.user._id
    });
    
    await expense.save();
    res.status(201).json({ success: true, data: expense });
  } catch (error: any) {
    res.status(400).json({ success: false, message: error.message });
  }
};

export const getExpenses = async (req: Request, res: Response) => {
  try {
    const { status, category, projectId } = req.query;
    const page = Math.max(parseInt(String(req.query.page), 10) || 1, 1);
    const limit = Math.min(Math.max(parseInt(String(req.query.limit), 10) || 10, 1), 100);
    const filter: any = {};
    if (status) filter.status = String(status);
    if (category) filter.category = String(category);
    if (projectId) {
      if (!mongoose.Types.ObjectId.isValid(String(projectId))) {
        return res.status(400).json({ success: false, message: 'Invalid projectId' });
      }
      filter.projectId = String(projectId);
    }

    const expenses = await Expense.find(filter)
      .populate('employeeId', 'firstName lastName email')
      .populate('approvedBy', 'name')
      .populate('projectId', 'name')
      .sort({ createdAt: -1 })
      .limit(limit)
      .skip((page - 1) * limit);

    const total = await Expense.countDocuments(filter);
    
    res.json({ 
      success: true, 
      data: expenses,
      pagination: { page, limit, total }
    });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getExpenseById = async (req: Request, res: Response) => {
  try {
    const expense = await Expense.findById(req.params.id)
      .populate('employeeId', 'firstName lastName email')
      .populate('approvedBy', 'name')
      .populate('projectId', 'name');
    
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found' });
    }
    res.json({ success: true, data: expense });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const approveExpense = async (req: Request, res: Response) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }
    
    const { status, notes, rejectionReason } = req.body;
    if (!DECISION_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: `status must be one of: ${DECISION_STATUSES.join(', ')}` });
    }
    if (status === 'rejected' && !(rejectionReason || notes)) {
      return res.status(400).json({ success: false, message: 'Rejection reason is required when rejecting an expense' });
    }

    const existing = await Expense.findById(req.params.id).select('createdBy status');
    if (!existing) {
      return res.status(404).json({ success: false, message: 'Expense not found' });
    }
    if (isSelfApproval(req.user, existing.createdBy)) {
      return res.status(403).json({ success: false, message: 'You cannot approve or reject your own expense' });
    }
    if (existing.status === 'paid') {
      return res.status(400).json({ success: false, message: 'Paid expenses cannot be re-decided' });
    }

    const update: Record<string, unknown> = {
      status,
      approvedBy: req.user._id,
      approvedAt: new Date()
    };
    if (notes !== undefined) update.notes = notes;
    if (status === 'rejected') update.rejectionReason = rejectionReason || notes;
    else update.$unset = { rejectionReason: 1 };

    const expense = await Expense.findByIdAndUpdate(req.params.id, update, { new: true, runValidators: true });
    
    if (!expense) {
      return res.status(404).json({ success: false, message: 'Expense not found' });
    }
    
    res.json({ success: true, data: expense });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};

export const getExpenseCategories = async (req: Request, res: Response) => {
  try {
    const categories = await Expense.distinct('category');
    res.json({ success: true, data: categories });
  } catch (error: any) {
    res.status(500).json({ success: false, message: error.message });
  }
};
