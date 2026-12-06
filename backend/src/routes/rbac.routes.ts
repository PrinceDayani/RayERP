import express, { NextFunction, Request, Response } from 'express';
import {
  getRoles,
  createRole,
  updateRole,
  deleteRole,
  bulkDeleteRoles,
  getPermissions,
  createPermission,
  assignRolesToUser,
  getUserPermissions,
  toggleRoleStatus,
  initializePermissions
} from '../controllers/rbacController';
import { reduceRolePermissions, getUsersByRoleLevel } from '../controllers/rolePermissionController';
import { protect } from '../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middleware/rbac.middleware';
import { hasAnyPermission, isAdmin, isRoot } from '../utils/effectivePermissions';
import { logger } from '../utils/logger';

const router = express.Router();

// Administrators, or holders of any of the given permissions.
const adminOr = (permissions: string[]) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    if ((await isAdmin(req.user)) || (await hasAnyPermission(req.user, permissions))) return next();
    return res.status(403).json({ message: 'Insufficient permissions' });
  } catch (error: any) {
    logger.error('RBAC route access check failed', { message: error?.message });
    return res.status(500).json({ message: 'Internal server error' });
  }
};

// Apply authentication to all routes
router.use(protect);

// Roles management - Root always has access, others need permission
router.get('/roles', requirePermission('roles.view'), getRoles);
router.post('/roles', adminOr(['roles.create', 'roles.manage']), createRole);
router.post('/roles/bulk-delete', requirePermission('roles.delete'), bulkDeleteRoles);
router.get('/roles/:roleId', requirePermission('roles.view'), async (req, res) => {
  try {
    const { Role } = await import('../models/Role');
    const role = await Role.findById(req.params.roleId);
    if (!role) return res.status(404).json({ success: false, message: 'Role not found' });
    res.json({ success: true, data: role });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch role', error });
  }
});
router.post('/roles/:roleId', adminOr(['roles.edit', 'roles.manage']), updateRole);
router.put('/roles/:roleId', adminOr(['roles.edit', 'roles.manage']), updateRole);
router.patch('/roles/:roleId/toggle-status', requirePermission('roles.edit'), toggleRoleStatus);
router.delete('/roles/:roleId', requirePermission('roles.delete'), deleteRole);

// Permissions management - Root always has access, others need permission
// The catalogue is also needed by whoever builds roles.
router.get('/permissions', requireAnyPermission(['permissions.view', 'roles.create', 'roles.edit', 'roles.manage']), getPermissions);
router.post('/permissions', requirePermission('permissions.create'), createPermission);
// Seed missing catalogue permissions (Root only)
router.post('/permissions/initialize', async (req, res) => {
  if (!isRoot(req.user)) {
    return res.status(403).json({ success: false, message: 'Only Root can initialize permissions' });
  }
  try {
    const result = await initializePermissions();
    res.json({ success: true, message: 'Permissions initialized', data: result });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to initialize permissions', error });
  }
});

// User role assignment; the controller limits which roles and users the actor may touch
router.put('/users/:userId/role', adminOr(['users.assign_roles']), assignRolesToUser);
// A user's role permissions: the user themselves, or holders of users.view
router.get('/users/:userId/permissions', getUserPermissions);

// High-level role management
router.post('/roles/:roleId/reduce-permissions', adminOr(['roles.edit', 'roles.manage']), reduceRolePermissions);
router.get('/users/by-level', adminOr(['users.view']), getUsersByRoleLevel);

export default router;
