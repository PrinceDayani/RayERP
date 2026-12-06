import { Request, Response, NextFunction } from 'express';
import User from '../../../models/User';
import Employee from '../employees/Employee';
import Attendance from './Attendance';
import { logger } from '../../../utils/logger';

export const requireAttendancePermission = (permission: string, allowSelfOnly = false) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.user) return res.status(401).json({ message: 'Authentication required' });

      const userId = req.user.id;
      const user = await User.findById(userId).populate('role');
      if (!user) return res.status(401).json({ message: 'User not found' });
      
      const userRole = user.role as any;
      // Root, Director bypass all checks
      if (userRole?.level >= 80) return next();

      // Check if user has the required permission
      const Employee = (await import('../employees/Employee')).default;
      const Department = (await import('../departments/Department')).default;
      
      const employee = await Employee.findOne({ user: userId });
      if (!employee) {
        return res.status(403).json({ message: 'Employee record not found' });
      }

      // Get department permissions
      const departmentNames = employee.departments || (employee.department ? [employee.department] : []);
      let hasPermission = false;
      
      if (departmentNames.length > 0) {
        const departments = await Department.find({ name: { $in: departmentNames }, status: 'active' });
        hasPermission = departments.some(dept => 
          dept.permissions && dept.permissions.includes(permission)
        );
      }

      if (!hasPermission) {
        return res.status(403).json({ 
          message: 'Department permission required',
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

      const userId = req.user.id;
      const user = await User.findById(userId).populate('role');
      if (!user) return res.status(401).json({ message: 'User not found' });
      
      const userRole = user.role as any;
      // Root, Director bypass all checks
      if (userRole?.level >= 80) return next();

      const employee = await Employee.findOne({ user: userId });
      if (!employee) {
        return res.status(403).json({ message: 'Employee record not found' });
      }

      if (!(await isManagerEmployee(employee, permission))) {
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