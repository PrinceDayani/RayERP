import { Request, Response } from 'express';
import { Role } from '../models/Role';
import User from '../models/User';
import { logger } from '../utils/logger';
import { isRoot, roleLevel } from '../utils/effectivePermissions';

export const reduceRolePermissions = async (req: Request, res: Response) => {
  try {
    const { roleId } = req.params;
    const { permissionsToRemove } = req.body;

    // Access (administrator or roles.edit) is checked by the route.
    const role = await Role.findById(roleId);
    if (!role) {
      return res.status(404).json({ message: 'Role not found' });
    }

    if (role.name?.toLowerCase() === 'root') {
      return res.status(403).json({ 
        message: 'Cannot modify Root role permissions' 
      });
    }

    if (!isRoot(req.user) && role.level >= roleLevel(req.user)) {
      return res.status(403).json({ message: 'You cannot modify a role at or above your own level' });
    }

    if (!permissionsToRemove || !Array.isArray(permissionsToRemove) || permissionsToRemove.length === 0) {
      return res.status(400).json({ 
        message: 'permissionsToRemove array is required and must not be empty' 
      });
    }

    const originalCount = role.permissions.length;
    const updatedPermissions = role.permissions.filter(
      (p: string) => !permissionsToRemove.includes(p)
    );

    role.permissions = updatedPermissions;
    await role.save();

    res.json({ 
      success: true,
      message: 'Permissions reduced successfully',
      role,
      removedCount: originalCount - updatedPermissions.length
    });
  } catch (error: any) {
    logger.error('Error reducing permissions', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error reducing permissions', error: error.message });
  }
};

export const getUsersByRoleLevel = async (req: Request, res: Response) => {
  try {
    const { minLevel } = req.query;

    // Access (administrator or users.view) is checked by the route.
    const level = minLevel ? parseInt(minLevel as string) : 80;
    if (isNaN(level)) {
      return res.status(400).json({ message: 'Invalid minLevel parameter' });
    }

    const roles = await Role.find({ level: { $gt: level }, isActive: true });
    const roleIds = roles.map(r => r._id);

    const users = await User.find({ role: { $in: roleIds }, status: 'active' })
      .populate('role')
      .select('-password')
      .sort({ createdAt: -1 });

    res.json({ success: true, users, count: users.length, minLevel: level });
  } catch (error: any) {
    logger.error('Error fetching users', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error fetching users', error: error.message });
  }
};
