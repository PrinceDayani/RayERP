import { Request, Response, NextFunction } from 'express';
import { hasAnyPermission, hasPermission } from '../utils/effectivePermissions';
import { logger } from '../utils/logger';

// Role and department permissions, with the Root / wildcard bypass.
export const requirePermission = (permission: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: 'Authentication required' });
      }

      if (!(await hasPermission(req.user, permission))) {
        return res.status(403).json({
          success: false,
          message: `Permission denied: ${permission} required`
        });
      }

      next();
    } catch (error: any) {
      logger.error('Budget permission error', { message: error?.message });
      res.status(500).json({ success: false, message: 'Error checking permissions' });
    }
  };
};

export const canViewBudgets = requirePermission('budgets.view');
export const canCreateBudgets = requirePermission('budgets.create');
export const canEditBudgets = requirePermission('budgets.edit');
export const canDeleteBudgets = requirePermission('budgets.delete');
export const canApproveBudgets = requirePermission('budgets.approve');
export const canAllocateBudgets = requirePermission('budgets.allocate');
export const canTrackBudgets = requirePermission('budgets.track');

// Legacy compatibility
export const canManageBudgets = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    if (await hasAnyPermission(req.user, ['budgets.create', 'budgets.edit'])) {
      return next();
    }

    return res.status(403).json({
      success: false,
      message: 'Permission denied: budgets.create or budgets.edit required'
    });
  } catch (error: any) {
    logger.error('Budget permission error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error checking permissions' });
  }
};
