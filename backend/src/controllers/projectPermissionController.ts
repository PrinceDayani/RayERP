import { Request, Response } from 'express';
import mongoose from 'mongoose';
import ProjectPermission from '../models/ProjectPermission';
import { logActivity } from '../utils/activityLogger';
import { logger } from '../utils/logger';

// Mounted at /projects/:id/permissions; ProjectPermission.user is a User id.
export const getProjectPermissions = async (req: Request, res: Response) => {
  try {
    const projectId = req.params.id;

    const permissions = await ProjectPermission.find({ project: projectId })
      .populate('user', 'name email')
      .populate('createdBy', 'name email');

    res.json({ success: true, data: permissions });
  } catch (error) {
    logger.error('Error fetching project permissions:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Failed to fetch project permissions' });
  }
};

export const setProjectPermissions = async (req: Request, res: Response) => {
  try {
    const projectId = req.params.id;
    const { userId: targetUserId, permissions } = req.body;
    const actingUserId = req.user!._id.toString();

    if (!targetUserId || !mongoose.Types.ObjectId.isValid(String(targetUserId)) || !Array.isArray(permissions)) {
      return res.status(400).json({
        success: false,
        message: 'User ID and permissions array are required'
      });
    }

    const existingPermission = await ProjectPermission.findOne({
      project: projectId,
      user: targetUserId
    });

    let result;
    if (existingPermission) {
      existingPermission.permissions = permissions;
      existingPermission.createdBy = req.user!._id;
      result = await existingPermission.save();
    } else {
      result = await ProjectPermission.create({
        project: projectId,
        user: targetUserId,
        permissions,
        createdBy: actingUserId
      });
    }

    await result.populate('user', 'name email');

    await logActivity({
      userId: actingUserId,
      userName: req.user?.name || 'Unknown',
      action: existingPermission ? 'update' : 'create',
      resource: 'Project Permissions',
      resourceType: 'project',
      resourceId: projectId,
      projectId,
      details: `${existingPermission ? 'Updated' : 'Set'} project permissions`,
      metadata: { projectId, userId: targetUserId, permissions }
    });

    res.json({ success: true, data: result });
  } catch (error) {
    logger.error('Error setting project permissions:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Failed to set project permissions' });
  }
};

export const removeProjectPermissions = async (req: Request, res: Response) => {
  try {
    const projectId = req.params.id;
    const targetUserId = req.params.userId;
    const actingUserId = req.user!._id.toString();

    const result = await ProjectPermission.findOneAndDelete({
      project: projectId,
      user: targetUserId
    });

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'Project permissions not found'
      });
    }

    await logActivity({
      userId: actingUserId,
      userName: req.user?.name || 'Unknown',
      action: 'delete',
      resource: 'Project Permissions',
      resourceType: 'project',
      resourceId: projectId,
      projectId,
      details: 'Removed project permissions',
      metadata: { projectId, userId: targetUserId }
    });

    res.json({ success: true, message: 'Project permissions removed successfully' });
  } catch (error) {
    logger.error('Error removing project permissions:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Failed to remove project permissions' });
  }
};

export const getUserProjectPermissions = async (req: Request, res: Response) => {
  try {
    const projectId = req.params.id;
    const targetUserId = req.params.userId;

    const permission = await ProjectPermission.findOne({
      project: projectId,
      user: targetUserId
    }).populate('user', 'name email');

    res.json({
      success: true,
      data: permission ? permission.permissions : []
    });
  } catch (error) {
    logger.error('Error fetching project permissions:', { message: error?.message });
    res.status(500).json({ success: false, message: 'Failed to fetch project permissions' });
  }
};
