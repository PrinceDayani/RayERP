import { Request, Response } from 'express';
import { Role } from '../models/Role';
import { Permission } from '../models/Permission';
import User from '../models/User';
import { logger } from '../utils/logger';
import { getEffectivePermissions, hasPermission, isRoot, roleLevel } from '../utils/effectivePermissions';

/**
 * Limits on what a non-Root actor may put into a role: a level below their own, and only
 * permissions they hold themselves. Returns a refusal message, or null when allowed.
 */
const roleGrantRefusal = async (actor: any, level: number | undefined, grantedPermissions: string[]): Promise<string | null> => {
  if (isRoot(actor)) return null;
  if (level !== undefined && Number(level) >= roleLevel(actor)) {
    return 'You cannot set a role level at or above your own';
  }
  if (grantedPermissions.length > 0) {
    const held = await getEffectivePermissions(actor);
    if (!held.has('*')) {
      const missing = grantedPermissions.filter(p => !held.has(p));
      if (missing.length > 0) return `You cannot grant permissions you do not hold: ${missing.join(', ')}`;
    }
  }
  return null;
};

// Roles Management
export const getRoles = async (req: Request, res: Response) => {
  try {
    const roles = await Role.find().sort({ level: -1 });
    res.json(roles);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching roles', error });
  }
};

export const createRole = async (req: Request, res: Response) => {
  try {
    const { name, description, permissions, level } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Role name is required' });
    }
    
    if (name.toLowerCase().trim() === 'root') {
      return res.status(403).json({ 
        message: 'Cannot create Root role. Root is hardcoded and unique.' 
      });
    }
    
    const existingRole = await Role.findOne({ name });
    if (existingRole) {
      return res.status(400).json({ message: 'Role already exists' });
    }

    const rolePermissions = permissions || [];
    const newRoleLevel = level || 50;

    const refusal = await roleGrantRefusal(req.user, newRoleLevel, rolePermissions);
    if (refusal) {
      return res.status(403).json({ message: refusal });
    }

    if (rolePermissions.length > 0) {
      const validPermissions = await Permission.find({ 
        name: { $in: rolePermissions },
        isActive: true 
      });
      
      const validPermissionNames = validPermissions.map(p => p.name);
      const invalidPermissions = rolePermissions.filter(
        (p: string) => !validPermissionNames.includes(p)
      );
      
      if (invalidPermissions.length > 0) {
        return res.status(400).json({ 
          message: 'Invalid permissions provided',
          invalidPermissions 
        });
      }
    }

    const role = new Role({ 
      name, 
      description, 
      permissions: rolePermissions,
      level: newRoleLevel,
      isDefault: false
    });
    await role.save();
    
    res.status(201).json({ 
      ...role.toObject(),
      message: rolePermissions.length === 0 
        ? 'Role created successfully with no permissions. Grant permissions to make it functional.' 
        : 'Role created successfully with assigned permissions.'
    });
  } catch (error) {
    res.status(500).json({ message: 'Error creating role', error });
  }
};

export const updateRole = async (req: Request, res: Response) => {
  try {
    const { roleId } = req.params;
    const { name, description, permissions, isActive, level } = req.body;

    const role = await Role.findById(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (role.name?.toLowerCase() === 'root' || (typeof name === 'string' && name.toLowerCase().trim() === 'root')) {
      return res.status(403).json({
        message: 'Cannot modify Root role. Root role is system-protected.'
      });
    }

    if (!isRoot(req.user) && role.level >= roleLevel(req.user)) {
      return res.status(403).json({ message: 'You cannot modify a role at or above your own level' });
    }

    const addedPermissions: string[] = Array.isArray(permissions)
      ? permissions.filter((p: string) => !(role.permissions || []).includes(p))
      : [];
    const refusal = await roleGrantRefusal(req.user, level, addedPermissions);
    if (refusal) {
      return res.status(403).json({ message: refusal });
    }

    if (role.isDefault && (name !== undefined || level !== undefined)) {
      if (name !== undefined && name !== role.name) {
        return res.status(403).json({ 
          message: 'Cannot modify name of default system roles. You can update permissions, description, and status only.' 
        });
      }
      if (level !== undefined && level !== role.level) {
        return res.status(403).json({ 
          message: 'Cannot modify level of default system roles. You can update permissions, description, and status only.' 
        });
      }
    }
    
    if (permissions !== undefined) {
      if (permissions.length > 0) {
        const validPermissions = await Permission.find({ 
          name: { $in: permissions },
          isActive: true 
        });
        
        const validPermissionNames = validPermissions.map(p => p.name);
        const invalidPermissions = permissions.filter(
          (p: string) => !validPermissionNames.includes(p)
        );
        
        if (invalidPermissions.length > 0) {
          return res.status(400).json({ 
            message: 'Invalid permissions provided',
            invalidPermissions 
          });
        }
      }
    }

    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (description !== undefined) updateData.description = description;
    if (permissions !== undefined) updateData.permissions = permissions;
    if (isActive !== undefined) updateData.isActive = isActive;
    if (level !== undefined) updateData.level = level;

    const updatedRole = await Role.findByIdAndUpdate(
      roleId,
      updateData,
      { new: true }
    );

    res.json(updatedRole);
  } catch (error) {
    res.status(500).json({ message: 'Error updating role', error });
  }
};

export const deleteRole = async (req: Request, res: Response) => {
  try {
    const { roleId } = req.params;
    
    const currentUser = await User.findById(req.user?.id).populate('role');
    const currentUserRole = currentUser?.role as any;
    
    if (currentUserRole?.name?.toLowerCase() !== 'root') {
      return res.status(403).json({ 
        message: 'Only Root user can delete roles' 
      });
    }
    
    const role = await Role.findById(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (role.name?.toLowerCase() === 'root') {
      return res.status(403).json({ 
        message: 'Cannot delete Root role' 
      });
    }

    if (role.isDefault) {
      return res.status(403).json({ 
        message: 'Cannot delete default system roles' 
      });
    }
    
    const usersWithRole = await User.find({ role: roleId });
    if (usersWithRole.length > 0) {
      return res.status(400).json({ 
        message: `Cannot delete role. It is assigned to ${usersWithRole.length} user(s).` 
      });
    }

    await Role.findByIdAndDelete(roleId);
    res.json({ message: 'Role deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting role', error });
  }
};

export const bulkDeleteRoles = async (req: Request, res: Response) => {
  try {
    const { roleIds } = req.body;
    
    const currentUser = await User.findById(req.user?.id).populate('role');
    const currentUserRole = currentUser?.role as any;
    
    if (currentUserRole?.name?.toLowerCase() !== 'root') {
      return res.status(403).json({ 
        message: 'Only Root user can delete roles' 
      });
    }
    
    if (!roleIds || !Array.isArray(roleIds) || roleIds.length === 0) {
      return res.status(400).json({ message: 'Role IDs array is required' });
    }
    
    let deleted = 0;
    const errors: string[] = [];
    
    for (const roleId of roleIds) {
      const role = await Role.findById(roleId);
      if (!role) {
        errors.push(`Role ${roleId} not found`);
        continue;
      }
      
      if (role.name?.toLowerCase() === 'root' || role.isDefault) {
        errors.push(`Cannot delete ${role.name} role`);
        continue;
      }
      
      const usersWithRole = await User.find({ role: roleId });
      if (usersWithRole.length > 0) {
        errors.push(`${role.name} is assigned to ${usersWithRole.length} user(s)`);
        continue;
      }
      
      await Role.findByIdAndDelete(roleId);
      deleted++;
    }
    
    res.json({ 
      message: `Successfully deleted ${deleted} role(s)`,
      deleted,
      errors: errors.length > 0 ? errors : undefined
    });
  } catch (error) {
    res.status(500).json({ message: 'Error bulk deleting roles', error });
  }
};

export const toggleRoleStatus = async (req: Request, res: Response) => {
  try {
    const { roleId } = req.params;
    
    const currentUser = await User.findById(req.user?.id).populate('role');
    const currentUserRole = currentUser?.role as any;
    
    if (currentUserRole?.name?.toLowerCase() !== 'root') {
      return res.status(403).json({ 
        message: 'Only Root user can toggle role status' 
      });
    }
    
    const role = await Role.findById(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (role.name?.toLowerCase() === 'root') {
      return res.status(403).json({ 
        message: 'Cannot deactivate Root role' 
      });
    }

    role.isActive = !role.isActive;
    await role.save();
    
    res.json({ message: `Role ${role.isActive ? 'activated' : 'deactivated'} successfully`, role });
  } catch (error) {
    res.status(500).json({ message: 'Error toggling role status', error });
  }
};

// Permissions Management
export const getPermissions = async (req: Request, res: Response) => {
  try {
    const permissions = await Permission.find().sort({ category: 1, name: 1 });
    res.json(permissions);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching permissions', error });
  }
};

export const createPermission = async (req: Request, res: Response) => {
  try {
    const { name, description, category } = req.body;
    
    const currentUser = await User.findById(req.user?.id).populate('role');
    const currentUserRole = currentUser?.role as any;
    
    if (currentUserRole?.name?.toLowerCase() !== 'root') {
      return res.status(403).json({ 
        message: 'Only Root user can create permissions' 
      });
    }
    
    const existingPermission = await Permission.findOne({ name });
    if (existingPermission) {
      return res.status(400).json({ message: 'Permission already exists' });
    }

    const permission = new Permission({ name, description, category });
    await permission.save();
    
    res.status(201).json(permission);
  } catch (error) {
    res.status(500).json({ message: 'Error creating permission', error });
  }
};

// User Role Assignment
export const assignRolesToUser = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    const { roleId } = req.body;

    if (!roleId) {
      return res.status(400).json({ message: 'Role ID is required' });
    }

    const role = await Role.findById(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (role.name?.toLowerCase() === 'root') {
      return res.status(403).json({
        message: 'Cannot assign Root role. Only one Root user is allowed.'
      });
    }

    if (!isRoot(req.user)) {
      const actorLevel = roleLevel(req.user);
      if (role.level >= actorLevel) {
        return res.status(403).json({ message: 'You cannot assign a role at or above your own level' });
      }
      // Nor change the role of someone at or above the actor (including Root).
      const target = await User.findById(userId).populate('role').select('role');
      if (target && (isRoot(target) || roleLevel(target) >= actorLevel)) {
        return res.status(403).json({ message: 'You cannot change the role of a user at or above your own level' });
      }
    }

    const user = await User.findByIdAndUpdate(
      userId,
      { role: roleId },
      { new: true }
    ).populate('role').select('-password');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: 'Error assigning role', error });
  }
};

export const getUserPermissions = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;

    if (String(req.user?._id) !== userId && !(await hasPermission(req.user, 'users.view'))) {
      return res.status(403).json({ message: 'Insufficient permissions' });
    }

    const user = await User.findById(userId).populate('role');
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const role = user.role as any;
    const permissions = role?.permissions || [];

    res.json({ permissions });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching user permissions', error });
  }
};

// Initialize default permissions
export const initializePermissions = async () => {
  const defaultPermissions = [
    // User Management
    { name: 'users.view', description: 'View users list and profiles', category: 'User Management' },
    { name: 'users.create', description: 'Create new user accounts', category: 'User Management' },
    { name: 'users.edit', description: 'Edit user information', category: 'User Management' },
    { name: 'users.delete', description: 'Delete user accounts', category: 'User Management' },
    { name: 'users.manage', description: 'Manage users', category: 'User Management' },
    { name: 'users.assign_roles', description: 'Assign roles to users', category: 'User Management' },
    { name: 'users.reset_password', description: 'Reset user passwords', category: 'User Management' },
    { name: 'users.activate_deactivate', description: 'Activate/deactivate users', category: 'User Management' },
    { name: 'users.change_password', description: 'Set the password of another user', category: 'User Management' },
    { name: 'users.approve_status', description: 'Approve or reject account status change requests', category: 'User Management' },

    // Department Management
    { name: 'departments.view', description: 'View the department directory', category: 'Department Management' },
    { name: 'departments.details', description: 'View a single department in detail', category: 'Department Management' },
    { name: 'departments.create', description: 'Create departments', category: 'Department Management' },
    { name: 'departments.edit', description: 'Edit department details', category: 'Department Management' },
    { name: 'departments.delete', description: 'Delete departments', category: 'Department Management' },
    { name: 'departments.view_members', description: 'View department membership', category: 'Department Management' },
    { name: 'departments.assign_members', description: 'Add or remove department members', category: 'Department Management' },
    { name: 'departments.manage_permissions', description: 'Grant or revoke department permissions', category: 'Department Management' },
    { name: 'departments.view_budget', description: 'View department budgets', category: 'Department Management' },
    { name: 'departments.adjust_budget', description: 'Adjust department budget allocations', category: 'Department Management' },
    { name: 'departments.view_expenses', description: 'View department expenses', category: 'Department Management' },
    { name: 'departments.view_goals', description: 'View department goals', category: 'Department Management' },
    { name: 'departments.view_history', description: 'View department change history', category: 'Department Management' },
    { name: 'departments.view_performance', description: 'View department performance metrics', category: 'Department Management' },
    { name: 'departments.view_settings', description: 'View department settings', category: 'Department Management' },

    // Employee Management
    { name: 'employees.view', description: 'View employee directory', category: 'Employee Management' },
    { name: 'employees.create', description: 'Add new employees', category: 'Employee Management' },
    { name: 'employees.edit', description: 'Edit employee details', category: 'Employee Management' },
    { name: 'employees.delete', description: 'Remove employees', category: 'Employee Management' },
    { name: 'employees.view_salary', description: 'View salary information', category: 'Employee Management' },
    { name: 'employees.edit_salary', description: 'Edit salary details', category: 'Employee Management' },
    { name: 'employees.view_bank_details', description: 'View bank account and UAN details', category: 'Employee Management' },
    { name: 'employees.edit_bank_details', description: 'Edit bank account and UAN details', category: 'Employee Management' },
    { name: 'attendance.view', description: 'View attendance records', category: 'Employee Management' },
    { name: 'attendance.mark', description: 'Mark attendance', category: 'Employee Management' },
    { name: 'attendance.edit', description: 'Edit attendance records', category: 'Employee Management' },
    { name: 'attendance.flexible_hours', description: 'No fixed start time: check-ins are never marked late (e.g. site staff)', category: 'Employee Management' },
    { name: 'attendance.card_sync', description: 'Push card-reader entries (creates auto-approved attendance)', category: 'Employee Management' },
    { name: 'leaves.view', description: 'View leave requests', category: 'Employee Management' },
    { name: 'leaves.apply', description: 'Apply for leaves', category: 'Employee Management' },
    { name: 'leaves.approve', description: 'Approve/reject leaves', category: 'Employee Management' },
    { name: 'leaves.cancel', description: 'Cancel leave requests', category: 'Employee Management' },

    // Payroll
    { name: 'payroll.view', description: 'View pay runs, payslips and advances', category: 'Payroll' },
    { name: 'payroll.manage', description: 'Manage payroll settings, statutory rates and salary structures', category: 'Payroll' },
    { name: 'payroll.run', description: 'Prepare and compute pay runs', category: 'Payroll' },
    { name: 'payroll.approve', description: 'Approve, post and mark paid pay runs and full & final settlements; disburse and cancel salary advances', category: 'Payroll' },
    { name: 'payroll.export', description: 'Export ECR, ESI, PT, TDS and bank transfer files', category: 'Payroll' },
    

    

    
    // Finance & Accounting
    { name: 'finance.view', description: 'Access the finance module', category: 'Finance & Accounting' },
    { name: 'finance.manage', description: 'Manage finance operations', category: 'Finance & Accounting' },
    { name: 'accounts.view', description: 'View chart of accounts', category: 'Finance & Accounting' },
    { name: 'accounts.create', description: 'Create accounts', category: 'Finance & Accounting' },
    { name: 'accounts.edit', description: 'Edit accounts', category: 'Finance & Accounting' },
    { name: 'accounts.delete', description: 'Delete accounts', category: 'Finance & Accounting' },
    { name: 'ledger.view', description: 'View general ledger', category: 'Finance & Accounting' },
    { name: 'ledger.export', description: 'Export ledger data', category: 'Finance & Accounting' },
    { name: 'journal.view', description: 'View journal entries', category: 'Finance & Accounting' },
    { name: 'journal.create', description: 'Create journal entries', category: 'Finance & Accounting' },
    { name: 'journal.edit', description: 'Edit journal entries', category: 'Finance & Accounting' },
    { name: 'journal.delete', description: 'Delete journal entries', category: 'Finance & Accounting' },
    { name: 'journal.approve', description: 'Approve journal entries', category: 'Finance & Accounting' },
    { name: 'journal.post', description: 'Post journal entries', category: 'Finance & Accounting' },
    
    // Invoicing & Billing
    { name: 'invoices.view', description: 'View invoices', category: 'Invoicing & Billing' },
    { name: 'invoices.create', description: 'Create invoices', category: 'Invoicing & Billing' },
    { name: 'invoices.edit', description: 'Edit invoices', category: 'Invoicing & Billing' },
    { name: 'invoices.delete', description: 'Delete invoices', category: 'Invoicing & Billing' },
    { name: 'invoices.send', description: 'Send invoices to customers', category: 'Invoicing & Billing' },
    { name: 'invoices.approve', description: 'Approve invoices', category: 'Invoicing & Billing' },
    { name: 'invoices.cancel', description: 'Cancel invoices', category: 'Invoicing & Billing' },
    { name: 'invoices.download', description: 'Download invoice PDFs', category: 'Invoicing & Billing' },
    { name: 'bills.view', description: 'View bills', category: 'Invoicing & Billing' },
    { name: 'bills.create', description: 'Create bills', category: 'Invoicing & Billing' },
    { name: 'bills.edit', description: 'Edit bills', category: 'Invoicing & Billing' },
    { name: 'bills.delete', description: 'Delete bills', category: 'Invoicing & Billing' },
    
    // Payments & Expenses
    { name: 'payments.view', description: 'View payments', category: 'Payments & Expenses' },
    { name: 'payments.create', description: 'Record payments', category: 'Payments & Expenses' },
    { name: 'payments.edit', description: 'Edit payments', category: 'Payments & Expenses' },
    { name: 'payments.delete', description: 'Delete payments', category: 'Payments & Expenses' },
    { name: 'payments.approve', description: 'Approve payments', category: 'Payments & Expenses' },
    { name: 'expenses.view', description: 'View expenses', category: 'Payments & Expenses' },
    { name: 'expenses.create', description: 'Create expenses', category: 'Payments & Expenses' },
    { name: 'expenses.edit', description: 'Edit expenses', category: 'Payments & Expenses' },
    { name: 'expenses.delete', description: 'Delete expenses', category: 'Payments & Expenses' },
    { name: 'expenses.approve', description: 'Approve expenses', category: 'Payments & Expenses' },
    
    // Project Management
    { name: 'projects.view', description: 'View projects', category: 'Project Management' },
    { name: 'projects.create', description: 'Create projects', category: 'Project Management' },
    { name: 'projects.edit', description: 'Edit projects', category: 'Project Management' },
    { name: 'projects.delete', description: 'Delete projects', category: 'Project Management' },
    { name: 'projects.archive', description: 'Archive projects', category: 'Project Management' },
    { name: 'projects.manage_team', description: 'Manage project team', category: 'Project Management' },
    { name: 'projects.view_all', description: 'View all projects regardless of assignment', category: 'Project Management' },
    { name: 'projects.edit_all', description: 'Edit and delete all projects regardless of assignment', category: 'Project Management' },
    { name: 'projects.manage_phases', description: 'Create, edit and submit project phases for review', category: 'Project Management' },
    { name: 'projects.review_phases', description: 'Review project phases assigned to your department', category: 'Project Management' },
    { name: 'tasks.view', description: 'View tasks', category: 'Project Management' },
    { name: 'tasks.create', description: 'Create tasks', category: 'Project Management' },
    { name: 'tasks.edit', description: 'Edit tasks', category: 'Project Management' },
    { name: 'tasks.delete', description: 'Delete tasks', category: 'Project Management' },
    { name: 'tasks.assign', description: 'Assign tasks', category: 'Project Management' },
    { name: 'tasks.change_status', description: 'Change task status', category: 'Project Management' },
    { name: 'tasks.view_all', description: 'View all tasks', category: 'Project Management' },
    { name: 'boq.approve', description: 'Approve bills of quantities', category: 'Project Management' },
    { name: 'billing.approve', description: 'Approve or reject milestone billings', category: 'Project Management' },
    { name: 'workorders.approve', description: 'Approve or reject work orders', category: 'Project Management' },
    { name: 'resources.view', description: 'View resource allocations, capacity and skill matrix', category: 'Project Management' },
    { name: 'resources.manage', description: 'Allocate resources and edit skills', category: 'Project Management' },
    { name: 'workflows.manage', description: 'Manage workflow templates and all workflow instances', category: 'Project Management' },

    // Timesheets
    { name: 'timesheets.approve', description: 'Approve or reject any timesheet', category: 'Timesheets' },
    { name: 'timesheets.view_all', description: 'View project timesheet reports for every project', category: 'Timesheets' },

    // Contracts & Billing
    { name: 'measurements.record', description: 'Record measurement book entries', category: 'Contracts & Billing' },
    { name: 'measurements.verify', description: 'Verify or reject measurement book entries', category: 'Contracts & Billing' },
    { name: 'rabills.manage', description: 'Prepare client running-account bills and record receipts', category: 'Contracts & Billing' },
    { name: 'rabills.approve', description: 'Certify client running-account bills', category: 'Contracts & Billing' },
    { name: 'subcontract.manage', description: 'Prepare subcontractor bills', category: 'Contracts & Billing' },
    { name: 'subcontract.approve', description: 'Approve and pay subcontractor bills', category: 'Contracts & Billing' },
    { name: 'labour.record', description: 'Record daily contract labour headcount', category: 'Contracts & Billing' },

    // Stores & Procurement
    { name: 'inventory.view', description: 'View items, stores, stock and movements', category: 'Stores & Procurement' },
    { name: 'inventory.manage', description: 'Manage items, stores and opening stock', category: 'Stores & Procurement' },
    { name: 'inventory.receive', description: 'Post goods receipts into stores', category: 'Stores & Procurement' },
    { name: 'inventory.issue', description: 'Issue material from stores to site work', category: 'Stores & Procurement' },
    { name: 'inventory.transfer', description: 'Transfer stock between stores', category: 'Stores & Procurement' },
    { name: 'inventory.adjust', description: 'Adjust stock with a reason', category: 'Stores & Procurement' },
    { name: 'procurement.view', description: 'View material requests, RFQs, quotes and purchase orders', category: 'Stores & Procurement' },
    { name: 'procurement.request', description: 'Raise material requests', category: 'Stores & Procurement' },
    { name: 'procurement.manage', description: 'Manage RFQs, vendor quotes and purchase orders', category: 'Stores & Procurement' },
    { name: 'procurement.approve', description: 'Approve material requests and purchase orders', category: 'Stores & Procurement' },

    // Plant & Machinery
    { name: 'equipment.view', description: 'View equipment, deployments, logs and maintenance', category: 'Plant & Machinery' },
    { name: 'equipment.manage', description: 'Manage the equipment register, deployments, rates and maintenance', category: 'Plant & Machinery' },
    { name: 'equipment.log', description: 'Record daily equipment logs', category: 'Plant & Machinery' },
    { name: 'equipment.approve', description: 'Approve equipment logs and post hire bills', category: 'Plant & Machinery' },

    // Quality & Safety
    { name: 'quality.view', description: 'View inspection plans, inspections, tests and NCRs', category: 'Quality & Safety' },
    { name: 'quality.manage', description: 'Manage inspection and test plans', category: 'Quality & Safety' },
    { name: 'quality.inspect', description: 'Raise and record inspections and material tests', category: 'Quality & Safety' },
    { name: 'quality.approve', description: 'Approve inspections and close NCRs', category: 'Quality & Safety' },
    { name: 'safety.view', description: 'View incidents, permits, toolbox talks and audits', category: 'Quality & Safety' },
    { name: 'safety.report', description: 'Report incidents and record toolbox talks', category: 'Quality & Safety' },
    { name: 'safety.manage', description: 'Manage permits, audits, investigations and incident closure', category: 'Quality & Safety' },

    // Compliance
    { name: 'compliance.view', description: 'View the guarantees and statutory documents register', category: 'Compliance' },
    { name: 'compliance.manage', description: 'Manage guarantees, insurance and licences, and receive expiry alerts', category: 'Compliance' },

    // Budget & Planning
    { name: 'budgets.view', description: 'View budgets', category: 'Budget & Planning' },
    { name: 'budgets.create', description: 'Create budgets', category: 'Budget & Planning' },
    { name: 'budgets.edit', description: 'Edit budgets', category: 'Budget & Planning' },
    { name: 'budgets.delete', description: 'Delete budgets', category: 'Budget & Planning' },
    { name: 'budgets.approve', description: 'Approve budgets', category: 'Budget & Planning' },
    { name: 'budgets.allocate', description: 'Allocate budget funds', category: 'Budget & Planning' },
    { name: 'budgets.track', description: 'Track budget utilization', category: 'Budget & Planning' },
    
    // Reports & Analytics
    { name: 'reports.view', description: 'View reports', category: 'Reports & Analytics' },
    { name: 'sales.view', description: 'View sales reports and summaries', category: 'Reports & Analytics' },
    { name: 'reports.create', description: 'Create custom reports', category: 'Reports & Analytics' },
    { name: 'reports.export', description: 'Export reports', category: 'Reports & Analytics' },
    { name: 'reports.schedule', description: 'Schedule reports', category: 'Reports & Analytics' },
    { name: 'analytics.view', description: 'View analytics dashboard', category: 'Analytics' },
    { name: 'analytics.financial', description: 'View financial analytics', category: 'Analytics' },
    { name: 'analytics.sales', description: 'View sales analytics', category: 'Analytics' },
    
    // Tender Management
    { name: 'tenders.view', description: 'View tenders', category: 'Tender Management' },
    { name: 'tenders.create', description: 'Create tenders', category: 'Tender Management' },
    { name: 'tenders.edit', description: 'Edit tenders', category: 'Tender Management' },
    { name: 'tenders.delete', description: 'Delete tenders', category: 'Tender Management' },
    { name: 'tenders.manage', description: 'Manage tender lifecycle', category: 'Tender Management' },
    { name: 'tenders.manage_bids', description: 'Manage bids and bidders', category: 'Tender Management' },
    { name: 'tenders.evaluate', description: 'Evaluate and score bids', category: 'Tender Management' },
    { name: 'tenders.award', description: 'Award tenders, record LOA and agreements', category: 'Tender Management' },
    { name: 'tenders.bid', description: 'Prepare and submit our bid on tenders we are chasing', category: 'Tender Management' },
    { name: 'tenders.finance', description: 'Record tender fee, EMD and performance guarantee', category: 'Tender Management' },

    // System Administration
    { name: 'admin.view', description: 'View admin panel', category: 'System Administration' },
    { name: 'admin.access', description: 'Perform administrative assignment operations', category: 'System Administration' },
    { name: 'admin.execute', description: 'Run maintenance and validation jobs', category: 'System Administration' },
    { name: 'admin.manage_sessions', description: 'Inspect and clean up user sessions', category: 'System Administration' },
    { name: 'system.view', description: 'View system settings', category: 'System Administration' },
    { name: 'system.manage', description: 'Manage system settings', category: 'System Administration' },
    { name: 'roles.view', description: 'View roles', category: 'System Administration' },
    { name: 'roles.create', description: 'Create roles', category: 'System Administration' },
    { name: 'roles.edit', description: 'Edit roles', category: 'System Administration' },
    { name: 'roles.delete', description: 'Delete roles', category: 'System Administration' },
    { name: 'roles.manage', description: 'Manage roles and permissions', category: 'System Administration' },
    { name: 'permissions.view', description: 'View the permission catalog', category: 'System Administration' },
    { name: 'permissions.create', description: 'Create permissions', category: 'System Administration' },
    { name: 'permissions.manage', description: 'Manage permissions', category: 'System Administration' },
    { name: 'settings.view', description: 'View system settings', category: 'System Administration' },
    { name: 'settings.edit', description: 'Edit system settings', category: 'System Administration' },
    { name: 'organization.view', description: 'View organisation setup', category: 'Organization' },
    { name: 'organization.manage', description: 'Manage organisation profile, timings, holidays, leave policy and locations', category: 'Organization' },
    { name: 'logs.view', description: 'View system logs', category: 'System Administration' },
    { name: 'logs.export', description: 'Export logs', category: 'System Administration' },
    { name: 'audit.view', description: 'View audit trail', category: 'System Administration' },
    { name: 'audit.manage', description: 'Clean up audit trail records', category: 'System Administration' },
    { name: 'activities.view', description: 'View and export the activity feed', category: 'System Administration' },
    { name: 'activities.view_all', description: 'View activity across all users, verify and audit the chain', category: 'System Administration' },
    { name: 'activities.revert', description: 'Revert a recorded activity', category: 'System Administration' },
    { name: 'backups.view', description: 'View backups', category: 'System Administration' },
    { name: 'backups.create', description: 'Create backups', category: 'System Administration' },
    { name: 'backups.restore', description: 'Restore from backup', category: 'System Administration' },
    { name: 'backups.manage', description: 'Manage system backups', category: 'System Administration' },
    { name: 'notifications.manage', description: 'Manage notifications', category: 'System Administration' },
    { name: 'dashboard.view', description: 'View dashboard', category: 'System Administration' },
    { name: 'dashboard.overview', description: 'View the company-wide dashboard overview, including financials', category: 'System Administration' },
    { name: 'data.export', description: 'Export data', category: 'System Administration' },
    { name: 'data.import', description: 'Import workbook data', category: 'System Administration' },

    // Site operations
    { name: 'compliance.view', description: 'View the guarantees, insurance and statutory documents register', category: 'Compliance' },
    { name: 'compliance.manage', description: 'Add, renew and close compliance documents; receive expiry alerts', category: 'Compliance' }
  ];

  try {
    let created = 0;
    let existing = 0;
    for (const permData of defaultPermissions) {
      const existingPerm = await Permission.findOne({ name: permData.name });
      if (!existingPerm) {
        await Permission.create(permData);
        created++;
      } else {
        existing++;
      }
    }
    return { created, existing, total: defaultPermissions.length };
  } catch (error) {
    logger.error('Error initializing permissions', { message: (error as any)?.message });
    throw error;
  }
};