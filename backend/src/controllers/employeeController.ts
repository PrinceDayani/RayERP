import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Employee, { EMPLOYEE_TIERS } from '../models/Employee';
import { loadViewer } from '../services/hierarchyService';
import Task from '../models/Task';
import User from '../models/User';
import { Role } from '../models/Role';
import Department from '../models/Department';
import { logger } from '../utils/logger';
// Socket will be imported dynamically to avoid circular dependency

// Helper function to check user permissions
const checkUserPermission = async (user: any, permission: string): Promise<boolean> => {
  if (!user) return false;
  
  try {
    const userDoc = await User.findById(user.id).populate('role');
    if (!userDoc) return false;
    
    const userRole = userDoc.role as any;
    
    const userPermissions = new Set<string>();
    
    // Check for wildcard permission (*)
    if (userRole?.permissions && userRole.permissions.includes('*')) {
      return true;
    }
    
    // Add role permissions
    if (userRole?.permissions) {
      userRole.permissions.forEach((perm: string) => userPermissions.add(perm));
    }
    
    // Add department permissions
    const employee = await Employee.findOne({ email: userDoc.email });
    if (employee) {
      const departmentNames = employee.departments || (employee.department ? [employee.department] : []);
      if (departmentNames.length > 0) {
        const departments = await Department.find({ 
          name: { $in: departmentNames },
          status: 'active'
        });
        departments.forEach(dept => {
          if (dept.permissions && dept.permissions.length > 0) {
            dept.permissions.forEach((perm: string) => userPermissions.add(perm));
          }
        });
      }
    }
    
    return userPermissions.has(permission);
  } catch (error) {
    logger.error('Error checking permission', { message: error instanceof Error ? error.message : 'Unknown error' });
    return false;
  }
};

export const getAllEmployees = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    const hasViewSalary = await checkUserPermission(user, 'employees.view_salary');
    
    // Pagination parameters
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 50;
    const skip = (page - 1) * limit;
    const search = req.query.search as string || '';
    const status = req.query.status as string;
    const department = req.query.department as string;
    
    // Build query
    const query: any = {};
    if (search) {
      query.$or = [
        { firstName: { $regex: search, $options: 'i' } },
        { lastName: { $regex: search, $options: 'i' } },
        { email: { $regex: search, $options: 'i' } },
        { employeeId: { $regex: search, $options: 'i' } },
        { position: { $regex: search, $options: 'i' } }
      ];
    }
    if (status) query.status = status;
    const tiers = String(req.query.tier ?? '')
      .split(',')
      .filter(t => (EMPLOYEE_TIERS as readonly string[]).includes(t));
    if (tiers.length) query.tier = { $in: tiers };
    if (department) {
      query.$or = [
        { department: department },
        { departments: department }
      ];
    }
    
    const total = await Employee.countDocuments(query);
    const employees = await Employee.find(query)
      .populate('manager', 'firstName lastName')
      .skip(skip)
      .limit(limit)
      .sort({ createdAt: -1 });
    
    // Hide salary if user doesn't have permission
    const sanitizedEmployees = employees.map(emp => {
      const empObj = emp.toObject();
      if (!hasViewSalary) {
        delete empObj.salary;
      }
      return empObj;
    });
    
    res.json({
      success: true,
      data: sanitizedEmployees,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching employees', error });
  }
};

export const getEmployeeById = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    const hasViewSalary = await checkUserPermission(user, 'employees.view_salary');
    
    const employee = await Employee.findById(req.params.id).populate('manager', 'firstName lastName');
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const empObj = employee.toObject();
    if (!hasViewSalary) {
      delete empObj.salary;
    }

    res.json({ success: true, data: empObj });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching employee' });
  }
};

export const createEmployee = async (req: Request, res: Response) => {
  try {
    const employeeData = req.body;
    
    // Generate unique employeeId with retry logic
    let nextId: string;
    let attempts = 0;
    const maxAttempts = 10;
    
    while (attempts < maxAttempts) {
      const lastEmployee = await Employee.findOne().sort({ createdAt: -1, employeeId: -1 }).limit(1);
      const lastIdNum = lastEmployee ? parseInt(lastEmployee.employeeId.replace(/\D/g, '')) : 0;
      nextId = `EMP${(lastIdNum + 1).toString().padStart(4, '0')}`;
      
      // Check if ID already exists
      const exists = await Employee.findOne({ employeeId: nextId });
      if (!exists) break;
      
      attempts++;
      if (attempts >= maxAttempts) {
        return res.status(500).json({ success: false, message: 'Failed to generate unique employee ID. Please try again.' });
      }
    }
    
    employeeData.employeeId = nextId;
    
    if (employeeData.department && !employeeData.departments) {
      employeeData.departments = [employeeData.department];
    } else if (employeeData.department && employeeData.departments && !employeeData.departments.includes(employeeData.department)) {
      employeeData.departments.push(employeeData.department);
    }
    
    const normalRole = await Role.findOne({ name: 'Normal' });
    if (!normalRole) {
      return res.status(400).json({ success: false, message: 'Normal role not found. Please ensure roles are seeded.' });
    }
    
    // Automatically create user for employee
    let user;
    try {
      user = await User.create({
        name: `${employeeData.firstName} ${employeeData.lastName}`,
        email: employeeData.email,
        password: employeeData.employeeId,
        role: normalRole._id,
        status: 'active'
      });
    } catch (userError: any) {
      return res.status(400).json({ success: false, message: 'Failed to create user' });
    }
    
    employeeData.user = user._id;
    
    try {
      const employee = new Employee(employeeData);
      await employee.save();
      
      const { io } = await import('../server');
      io.emit('employee:created', employee);
      
      const { RealTimeEmitter } = await import('../utils/realTimeEmitter');
      await RealTimeEmitter.emitDashboardStats();
      await RealTimeEmitter.emitActivityLog({
        type: 'employee',
        message: `New employee ${employee.firstName} ${employee.lastName} added`,
        user: req.user?.name || 'System',
        userId: req.user?._id?.toString(),
        metadata: { employeeId: employee._id, employeeName: `${employee.firstName} ${employee.lastName}` }
      });
      
      res.status(201).json({ success: true, data: employee });
    } catch (employeeError: any) {
      await User.findByIdAndDelete(user._id);
      
      // Handle duplicate key errors
      if (employeeError.code === 11000) {
        const field = Object.keys(employeeError.keyPattern || {})[0];
        return res.status(400).json({
          success: false,
          message: `Employee with this ${field} already exists. Please use a different ${field}.`
        });
      }
      throw employeeError;
    }
  } catch (error: any) {
    // Handle duplicate key errors at top level
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0];
      return res.status(400).json({
        success: false,
        message: `Employee with this ${field} already exists. Please use a different ${field}.`
      });
    }
    res.status(400).json({ success: false, message: 'Error creating employee' });
  }
};

// Tier and reports-to decide who approves whom, so they are validated here and nobody below
// level 80 may change their own.
const checkReportingLine = async (
  req: Request,
  updateData: Record<string, unknown>
): Promise<{ status: number; message: string } | null> => {
  const touchesTier = 'tier' in updateData;
  const touchesManager = 'manager' in updateData;
  if (!touchesTier && !touchesManager) return null;

  if (touchesTier) {
    if (updateData.tier === '') updateData.tier = null;
    if (updateData.tier !== null && !(EMPLOYEE_TIERS as readonly unknown[]).includes(updateData.tier)) {
      return { status: 400, message: `Tier must be one of: ${EMPLOYEE_TIERS.join(', ')}` };
    }
  }
  if (touchesManager) {
    if (updateData.manager === '') updateData.manager = null;
    if (updateData.manager !== null) {
      const managerId = String(updateData.manager);
      if (!mongoose.Types.ObjectId.isValid(managerId)) return { status: 400, message: 'Invalid manager' };
      if (managerId === req.params.id) return { status: 400, message: 'An employee cannot report to themselves' };
      if (!(await Employee.exists({ _id: managerId }))) return { status: 400, message: 'Manager not found' };
    }
  }

  const current = await Employee.findById(req.params.id).select('user tier manager').lean();
  if (!current) return null;
  const changesOwnLine =
    String(current.user) === String(req.user!._id) &&
    ((touchesTier && (current.tier ?? null) !== updateData.tier) ||
      (touchesManager && String(current.manager ?? null) !== String(updateData.manager)));
  if (changesOwnLine && !(await loadViewer(String(req.user!._id))).fullAccess) {
    return { status: 403, message: 'You cannot change your own tier or reporting line' };
  }
  return null;
};

export const updateEmployee = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    const updateData = req.body;
    
    // Check if salary is being updated
    if (updateData.salary !== undefined) {
      const hasEditSalary = await checkUserPermission(user, 'employees.edit_salary');
      if (!hasEditSalary) {
        return res.status(403).json({ 
          message: 'Insufficient permissions to edit salary',
          required: 'employees.edit_salary'
        });
      }
    }
    
    if (updateData.user === null || updateData.user === undefined || updateData.user === '') {
      return res.status(400).json({ success: false, message: 'Employee must have an associated user' });
    }
    
    if (updateData.user) {
      const userExists = await User.findById(updateData.user);
      if (!userExists) {
        return res.status(400).json({ success: false, message: 'User does not exist' });
      }
    }

    const reportingLineError = await checkReportingLine(req, updateData);
    if (reportingLineError) {
      return res.status(reportingLineError.status).json({ success: false, message: reportingLineError.message });
    }

    if (updateData.department) {
      const currentEmployee = await Employee.findById(req.params.id);
      if (currentEmployee) {
        const departments = currentEmployee.departments || [];
        if (!departments.includes(updateData.department)) {
          updateData.departments = [...departments, updateData.department];
        }
      }
    }
    
    const employee = await Employee.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    );
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    // Sync user data with employee data
    if (employee.user && (updateData.firstName || updateData.lastName || updateData.email)) {
      const userUpdate: any = {};
      if (updateData.firstName || updateData.lastName) {
        userUpdate.name = `${employee.firstName} ${employee.lastName}`;
      }
      if (updateData.email) {
        userUpdate.email = employee.email;
      }
      if (Object.keys(userUpdate).length > 0) {
        await User.findByIdAndUpdate(employee.user, userUpdate);
      }
    }
    
    const { io } = await import('../server');
    io.emit('employee:updated', employee);
    
    const { RealTimeEmitter } = await import('../utils/realTimeEmitter');
    await RealTimeEmitter.emitDashboardStats();
    await RealTimeEmitter.emitActivityLog({
      type: 'employee',
      message: `Employee ${employee.firstName} ${employee.lastName} updated`,
      user: req.user?.name || 'System',
      userId: req.user?._id?.toString(),
      metadata: { employeeId: employee._id, employeeName: `${employee.firstName} ${employee.lastName}` }
    });
    
    res.json({ success: true, data: employee });
  } catch (error: any) {
    res.status(400).json({ success: false, message: 'Error updating employee' });
  }
};

export const deleteEmployee = async (req: Request, res: Response) => {
  try {
    const employee = await Employee.findById(req.params.id);
    if (!employee) {
      return res.status(404).json({ message: 'Employee not found' });
    }
    
    await User.findByIdAndDelete(employee.user);
    await Employee.findByIdAndDelete(req.params.id);
    
    const { io } = await import('../server');
    io.emit('employee:deleted', { id: req.params.id });
    
    const { RealTimeEmitter } = await import('../utils/realTimeEmitter');
    await RealTimeEmitter.emitDashboardStats();
    await RealTimeEmitter.emitActivityLog({
      type: 'employee',
      message: `Employee ${employee.firstName} ${employee.lastName} deleted`,
      user: req.user?.name || 'System',
      userId: req.user?._id?.toString(),
      metadata: { employeeId: employee._id, employeeName: `${employee.firstName} ${employee.lastName}` }
    });
    
    res.json({ message: 'Employee and associated user deleted successfully' });
  } catch (error: any) {
    res.status(500).json({ message: 'Error deleting employee', error: error.message });
  }
};

export const getEmployeeTasks = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const roleName = typeof user.role === 'object' && 'name' in user.role ? user.role.name : null;

    // Resolve the target employee to its User identity; Task.assignedTo refs User, not Employee.
    const targetEmployee = await Employee.findById(req.params.id).select('user');
    if (!targetEmployee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    // Non-admin users can only see their own tasks
    if (roleName !== 'Root' && roleName !== 'Super Admin') {
      const employee = await Employee.findOne({ user: user._id });
      if (!employee || employee._id.toString() !== req.params.id) {
        return res.status(403).json({ success: false, message: 'Access denied: You can only view your own tasks' });
      }
    }

    const tasks = await Task.find({ assignedTo: targetEmployee.user })
      .populate('project', 'name')
      .populate('assignedBy', 'name email');
    res.json({ success: true, data: tasks });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching employee tasks' });
  }
};

export const getEmployeeTaskStats = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const roleName = typeof user.role === 'object' && 'name' in user.role ? user.role.name : null;
    
    // Non-admin users can only see their own stats
    if (roleName !== 'Root' && roleName !== 'Super Admin') {
      const employee = await Employee.findOne({ user: user._id });
      if (!employee || employee._id.toString() !== req.params.id) {
        return res.status(403).json({ success: false, message: 'Access denied: You can only view your own statistics' });
      }
    }

    const employeeId = req.params.id;
    const total = await Task.countDocuments({ assignedTo: employeeId });
    const completed = await Task.countDocuments({ assignedTo: employeeId, status: 'completed' });
    const inProgress = await Task.countDocuments({ assignedTo: employeeId, status: 'in-progress' });
    const overdue = await Task.countDocuments({ 
      assignedTo: employeeId,
      dueDate: { $lt: new Date() }, 
      status: { $ne: 'completed' } 
    });
    
    const stats = {
      total,
      completed,
      inProgress,
      overdue
    };
    
    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching employee task stats' });
  }
};