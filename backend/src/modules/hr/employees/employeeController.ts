import { Request, Response } from 'express';
import mongoose from 'mongoose';
import path from 'path';
import Employee, { EMPLOYEE_TIERS } from './Employee';
import { loadViewer } from '../../../services/hierarchyService';
import Task from '../../../models/Task';
import User from '../../../models/User';
import { Role } from '../../../models/Role';
import { logger } from '../../../utils/logger';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';
import { ADMIN_ROOM } from '../../../socket/auth.socket';
import { resolveHrDocumentPath } from '../../../middleware/upload.middleware';
// Socket will be imported dynamically to avoid circular dependency

// Admins, or holders of the permission through their role or a department.
const checkUserPermission = async (user: any, permission: string): Promise<boolean> =>
  !!user && ((await isAdmin(user)) || (await hasPermission(user, permission)));

// Pay and banking columns are permission-gated; everything else in the record
// is visible to anyone holding employees.view.
const sanitizeEmployee =(employee: any, hasViewSalary: boolean, hasViewBank: boolean) => {
  const empObj = typeof employee.toObject === 'function' ? employee.toObject() : employee;
  if (!hasViewSalary) {
    delete empObj.salary;
    delete empObj.compensation;
    delete empObj.salaryHistory;
  }
  if (!hasViewBank) {
    delete empObj.bankDetails;
    if (empObj.statutory) {
      const { uanNumber, ...rest } = empObj.statutory;
      empObj.statutory = rest;
    }
  }
  return empObj;
};

// Employee records carry pay and bank fields, so events go to administrators and the
// employee's own user, never to every connected client.
const emitEmployeeEvent = async (event: string, payload: unknown, userId: unknown) => {
  const { io } = await import('../../../server');
  io.to(userId ? [ADMIN_ROOM, `user-${userId}`] : ADMIN_ROOM).emit(event, payload);
};

// Escape user input before it reaches a $regex operator.
const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const getAllEmployees = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    const hasViewSalary = await checkUserPermission(user, 'employees.view_salary');
    const hasViewBank = await checkUserPermission(user, 'employees.view_bank_details');

    // Pagination parameters
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 50, 200);
    const skip = (page - 1) * limit;
    const search = req.query.search as string || '';
    const status = req.query.status as string;
    const department = req.query.department as string;
    const workLocation = req.query.workLocation as string;
    const projectAssignment = req.query.projectAssignment as string;
    const employmentCategory = req.query.employmentCategory as string;

    // Build query
    const query: any = {};
    const and: any[] = [];
    if (search) {
      const rx = { $regex: escapeRegex(search), $options: 'i' };
      and.push({
        $or: [
          { firstName: rx },
          { lastName: rx },
          { email: rx },
          { employeeId: rx },
          { position: rx },
          { workLocation: rx },
          { projectAssignment: rx },
          { reportingAuthority: rx }
        ]
      });
    }
    if (status) query.status = status;
    const tiers = String(req.query.tier ?? '')
      .split(',')
      .filter(t => (EMPLOYEE_TIERS as readonly string[]).includes(t));
    if (tiers.length) query.tier = { $in: tiers };
    if (department) {
      and.push({ $or: [{ department }, { departments: department }] });
    }
    if (workLocation) query.workLocation = workLocation;
    if (projectAssignment) query.projectAssignment = projectAssignment;
    if (employmentCategory) query.employmentCategory = employmentCategory;
    if (and.length) query.$and = and;

    const total = await Employee.countDocuments(query);
    const employees = await Employee.find(query)
      .populate('manager', 'firstName lastName')
      .skip(skip)
      .limit(limit)
      .sort({ createdAt: -1 });

    const sanitizedEmployees = employees.map(emp => sanitizeEmployee(emp, hasViewSalary, hasViewBank));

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
    const hasViewBank = await checkUserPermission(user, 'employees.view_bank_details');

    const employee = await Employee.findById(req.params.id).populate('manager', 'firstName lastName');
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    res.json({ success: true, data: sanitizeEmployee(employee, hasViewSalary, hasViewBank) });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching employee' });
  }
};

// Distinct values backing the directory filter dropdowns.
export const getEmployeeFilterOptions = async (_req: Request, res: Response) => {
  try {
    const [workLocations, projectAssignments, employmentCategories] = await Promise.all([
      Employee.distinct('workLocation'),
      Employee.distinct('projectAssignment'),
      Employee.distinct('employmentCategory')
    ]);

    const clean = (values: any[]) => values.filter((v): v is string => typeof v === 'string' && v.length > 0).sort();

    res.json({
      success: true,
      data: {
        workLocations: clean(workLocations),
        projectAssignments: clean(projectAssignments),
        employmentCategories: clean(employmentCategories)
      }
    });
  } catch (error: any) {
    logger.error('Error fetching employee filter options', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error fetching filter options' });
  }
};

export const createEmployee = async (req: Request, res: Response) => {
  try {
    const employeeData = req.body;

    // Same gates the update path applies, so create cannot be used to set
    // pay or banking fields the caller is not cleared for.
    if (employeeData.salary !== undefined || employeeData.compensation !== undefined) {
      const hasEditSalary = await checkUserPermission(req.user, 'employees.edit_salary');
      if (!hasEditSalary) {
        return res.status(403).json({
          success: false,
          message: 'Insufficient permissions to set salary',
          required: 'employees.edit_salary'
        });
      }
    }
    if (employeeData.bankDetails !== undefined || employeeData.statutory !== undefined) {
      const hasEditBank = await checkUserPermission(req.user, 'employees.edit_bank_details');
      if (!hasEditBank) {
        return res.status(403).json({
          success: false,
          message: 'Insufficient permissions to set bank or statutory details',
          required: 'employees.edit_bank_details'
        });
      }
    }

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
    
    // Self-healing: the baseline role is created on demand so employee creation
    // does not depend on SEED_ON_STARTUP having run against this database.
    const { ensureNormalRole } = await import('../../../utils/seedDefaultRoles');
    const normalRole = await ensureNormalRole();
    if (!normalRole) {
      return res.status(500).json({ success: false, message: 'Could not resolve the baseline role for the new user' });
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
      if (userError.code === 11000) {
        return res.status(400).json({
          success: false,
          message: 'A user account already exists for this email address'
        });
      }
      logger.error('Failed to create user for new employee', { message: userError?.message });
      return res.status(400).json({
        success: false,
        message: userError?.message || 'Failed to create user'
      });
    }
    
    employeeData.user = user._id;
    
    try {
      const employee = new Employee(employeeData);
      await employee.save();
      
      await emitEmployeeEvent('employee:created', employee, employee.user);
      
      const { RealTimeEmitter } = await import('../../../utils/realTimeEmitter');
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

// Top-level Employee fields an update may set; dotted keys ("salary.basic") are matched on their root
const PROTECTED_EMPLOYEE_FIELDS = new Set(['_id', '__v', 'createdAt', 'updatedAt']);
const EMPLOYEE_FIELD_ROOTS = new Set(Object.keys(Employee.schema.paths).map(path => path.split('.')[0]));

export const updateEmployee = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    const updateData: Record<string, any> = {};
    for (const [key, value] of Object.entries(req.body || {})) {
      const root = key.split('.')[0];
      if (key.startsWith('$') || PROTECTED_EMPLOYEE_FIELDS.has(root) || !EMPLOYEE_FIELD_ROOTS.has(root)) continue;
      updateData[key] = value;
    }
    const touches = (roots: string[]) => Object.keys(updateData).some(key => roots.includes(key.split('.')[0]));

    // Check if salary is being updated
    if (touches(['salary', 'compensation', 'salaryHistory'])) {
      const hasEditSalary = await checkUserPermission(user, 'employees.edit_salary');
      if (!hasEditSalary) {
        return res.status(403).json({
          message: 'Insufficient permissions to edit salary',
          required: 'employees.edit_salary'
        });
      }
    }

    if (touches(['bankDetails', 'statutory'])) {
      const hasEditBank = await checkUserPermission(user, 'employees.edit_bank_details');
      if (!hasEditBank) {
        return res.status(403).json({
          message: 'Insufficient permissions to edit bank or statutory details',
          required: 'employees.edit_bank_details'
        });
      }
    }

    // Only reject an explicit attempt to clear the link. A partial update that
    // simply omits `user` must pass through untouched.
    if ('user' in updateData && !updateData.user) {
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
    
    await emitEmployeeEvent('employee:updated', employee, employee.user);
    
    const { RealTimeEmitter } = await import('../../../utils/realTimeEmitter');
    await RealTimeEmitter.emitDashboardStats();
    await RealTimeEmitter.emitActivityLog({
      type: 'employee',
      message: `Employee ${employee.firstName} ${employee.lastName} updated`,
      user: req.user?.name || 'System',
      userId: req.user?._id?.toString(),
      metadata: { employeeId: employee._id, employeeName: `${employee.firstName} ${employee.lastName}` }
    });

    // employees.edit alone does not clear the caller to read pay or bank columns.
    const [hasViewSalary, hasViewBank] = await Promise.all([
      checkUserPermission(user, 'employees.view_salary'),
      checkUserPermission(user, 'employees.view_bank_details')
    ]);
    res.json({ success: true, data: sanitizeEmployee(employee, hasViewSalary, hasViewBank) });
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
    
    await emitEmployeeEvent('employee:deleted', { id: req.params.id }, employee.user);
    
    const { RealTimeEmitter } = await import('../../../utils/realTimeEmitter');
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

// True when [userId] is the employee's supervisor or anywhere up their chain of managers.
const isAboveInReportingLine = async (
  employee: { manager?: unknown; supervisor?: unknown },
  userId: string
): Promise<boolean> => {
  if (employee.supervisor) {
    const supervisor = await Employee.findById(employee.supervisor).select('user').lean();
    if (supervisor && String(supervisor.user) === userId) return true;
  }
  const seen = new Set<string>();
  let managerId = employee.manager ? String(employee.manager) : null;
  while (managerId && !seen.has(managerId) && seen.size < 20) {
    seen.add(managerId);
    const manager = await Employee.findById(managerId).select('user manager').lean();
    if (!manager) return false;
    if (String(manager.user) === userId) return true;
    managerId = manager.manager ? String(manager.manager) : null;
  }
  return false;
};

/**
 * GET /api/employees/:id/documents/:documentId/download
 * Employee documents (ID scans, certificates) are private: the employee, anyone above them in
 * the reporting line, holders of employees.view, or administrators.
 */
export const downloadEmployeeDocument = async (req: Request, res: Response) => {
  try {
    const employee = await Employee.findById(req.params.id).select('user manager supervisor documents').lean();
    const document = employee?.documents?.find(doc => String(doc._id) === req.params.documentId);
    if (!employee || !document) {
      return res.status(404).json({ success: false, message: 'Document not found' });
    }

    const userId = String(req.user!._id);
    const allowed =
      String(employee.user) === userId ||
      (await checkUserPermission(req.user, 'employees.view')) ||
      (await isAboveInReportingLine(employee, userId));
    if (!allowed) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    const filePath = resolveHrDocumentPath(document.url);
    if (!filePath) {
      return res.status(404).json({ success: false, message: 'Document file not found' });
    }

    // Always a download, typed as recorded at upload (older records: from the file extension).
    res.attachment(document.name);
    res.type(document.mimeType || path.extname(filePath) || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath, err => {
      if (err) {
        logger.error('Error streaming employee document', { message: err.message });
        if (!res.headersSent) res.status(500).json({ success: false, message: 'Error downloading document' });
      }
    });
  } catch (error: any) {
    logger.error('Error downloading employee document', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error downloading document' });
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

    // Task.assignedTo refs User, so count against the employee's User identity.
    const targetEmployee = await Employee.findById(req.params.id).select('user');
    if (!targetEmployee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const assignee = targetEmployee.user;
    const total = await Task.countDocuments({ assignedTo: assignee });
    const completed = await Task.countDocuments({ assignedTo: assignee, status: 'completed' });
    const inProgress = await Task.countDocuments({ assignedTo: assignee, status: 'in-progress' });
    const overdue = await Task.countDocuments({
      assignedTo: assignee,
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