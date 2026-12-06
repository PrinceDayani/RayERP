import { Request, Response, NextFunction } from 'express';
import Employee from '../employees/Employee';
import { logger } from '../../../utils/logger';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';

export const requireLeavePermission = (permission: string, allowSelfOnly = false) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) return res.status(401).json({ message: 'Authentication required' });

      if (await isAdmin(req.user)) return next();

      const employee = await Employee.findOne({ user: req.user._id });
      if (!employee) {
        return res.status(403).json({ message: 'Employee record not found' });
      }

      // Role and department permissions together.
      if (!(await hasPermission(req.user, permission))) {
        return res.status(403).json({
          message: 'Insufficient permissions',
          required: permission
        });
      }

      // For self-only operations (like applying for leave), check if it's their own record
      if (allowSelfOnly && req.method === 'POST') {
        const employeeIdFromBody = req.body.employee;
        
        if (employeeIdFromBody && employeeIdFromBody !== employee._id.toString()) {
          return res.status(403).json({ 
            message: 'You can only apply for your own leave' 
          });
        }
        
        // If no employee specified in body, set it to current user's employee
        if (!employeeIdFromBody) {
          req.body.employee = employee._id;
        }
      }

      next();
    } catch (error: any) {
      logger.error('Leave permission error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};

export const requireLeaveManagerPermission = (permission: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) return res.status(401).json({ message: 'Authentication required' });

      if (await isAdmin(req.user)) return next();

      const employee = await Employee.findOne({ user: req.user._id });
      if (!employee) {
        return res.status(403).json({ message: 'Employee record not found' });
      }

      // The org tier decides once HR has set it: management and team leaders review leave.
      if (employee.tier) {
        if (employee.tier === 'management' || employee.tier === 'team_leader') return next();
        return res.status(403).json({ message: 'Manager-level permission required', required: permission });
      }

      // Check if user is a manager
      const isManager = employee.position &&
        (employee.position.toLowerCase().includes('manager') || 
         employee.position.toLowerCase().includes('supervisor') ||
         employee.position.toLowerCase().includes('lead') ||
         employee.position.toLowerCase().includes('head'));

      if (!isManager && !(await hasPermission(req.user, permission))) {
        return res.status(403).json({
          message: 'Manager-level permission required',
          required: permission
        });
      }

      next();
    } catch (error: any) {
      logger.error('Leave manager permission error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};
