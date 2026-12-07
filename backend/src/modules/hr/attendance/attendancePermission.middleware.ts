import { Request, Response, NextFunction } from 'express';
import Employee from '../employees/Employee';
import Attendance from './Attendance';
import { logger } from '../../../utils/logger';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';
import { isApprover, loadViewer } from '../../../services/hierarchyService';

export const requireAttendancePermission = (permission: string, allowSelfOnly = false) => {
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

      // For self-only operations (like marking attendance), check if it's their own record
      if (allowSelfOnly && (req.method === 'POST' || req.method === 'PUT')) {
        const attendanceId = req.params.id;
        const employeeIdFromBody = req.body.employee;
        
        // For new records, check if they're marking for themselves
        if (req.method === 'POST' && employeeIdFromBody) {
          if (employeeIdFromBody !== employee._id.toString()) {
            return res.status(403).json({ 
              message: 'You can only mark your own attendance' 
            });
          }
        }
        
        // For updates, check if it's their own attendance record
        if (req.method === 'PUT' && attendanceId) {
          const attendance = await Attendance.findById(attendanceId);
          if (attendance && attendance.employee.toString() !== employee._id.toString()) {
            return res.status(403).json({ 
              message: 'You can only update your own attendance' 
            });
          }
        }
      }

      next();
    } catch (error: any) {
      logger.error('Attendance permission error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};

// Reviewers only, by the hierarchy service's approver rule (the same one the app shows Team and
// Approvals by); [permission] is reported back when access is refused.
export const requireManagerPermission = (permission: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) return res.status(401).json({ message: 'Authentication required' });

      if (!(await isApprover(await loadViewer(String(req.user._id))))) {
        return res.status(403).json({
          message: 'Manager-level permission required',
          required: permission
        });
      }

      next();
    } catch (error: any) {
      logger.error('Manager permission error', { message: error?.message });
      res.status(500).json({ message: 'Internal server error' });
    }
  };
};
