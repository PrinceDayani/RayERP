import { Request, Response, NextFunction } from 'express';
import { logger } from '../../../utils/logger';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';

interface AuthenticatedRequest extends Request {
  user?: any;
}

// Admins, or holders of the permission through their role or a department.
const requireSalaryPermission = (permission: string, message: string) =>
  async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    try {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentication required' });
      }
      if ((await isAdmin(req.user)) || (await hasPermission(req.user, permission))) {
        return next();
      }
      return res.status(403).json({ message, required: permission });
    } catch (error: any) {
      logger.error('Salary permission middleware error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };

export const canViewSalary = requireSalaryPermission(
  'employees.view_salary',
  'Insufficient permissions to view salary information'
);

export const canEditSalary = requireSalaryPermission(
  'employees.edit_salary',
  'Insufficient permissions to edit salary information'
);
