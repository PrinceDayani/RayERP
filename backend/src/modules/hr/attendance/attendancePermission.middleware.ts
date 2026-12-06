import { Request, Response, NextFunction } from 'express';
import Employee from '../employees/Employee';
import Attendance from './Attendance';
import { logger } from '../../../utils/logger';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';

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

// A manager by org tier (management, team leader). Employees without a tier fall back to job title
// (manager / supervisor / lead) or a department granting [permission]. Shared with the hierarchy
// service so route access and record visibility use the same rule.
export const isManagerEmployee = async (
  employee: { tier?: string; position?: string; departments?: string[]; department?: string },
  permission: string
): Promise<boolean> => {
  if (employee.tier) return employee.tier === 'management' || employee.tier === 'team_leader';
  const position = employee.position?.toLowerCase() ?? '';
  if (position.includes('manager') || position.includes('supervisor') || position.includes('lead')) return true;

  const departmentNames = employee.departments || (employee.department ? [employee.department] : []);
  if (departmentNames.length === 0) return false;
  const Department = (await import('../departments/Department')).default;
  const departments = await Department.find({ name: { $in: departmentNames }, status: 'active' });
  return departments.some(dept => dept.permissions && dept.permissions.includes(permission));
};

export const requireManagerPermission = (permission: string) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) return res.status(401).json({ message: 'Authentication required' });

      if (await isAdmin(req.user)) return next();

      const employee = await Employee.findOne({ user: req.user._id });
      if (!employee) {
        return res.status(403).json({ message: 'Employee record not found' });
      }

      // The tier decides once HR has set it; untiered employees may also hold the permission
      // through their role.
      const isManager =
        (await isManagerEmployee(employee, permission)) ||
        (!employee.tier && (await hasPermission(req.user, permission)));
      if (!isManager) {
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
