import { Request, Response } from 'express';
import mongoose from 'mongoose';
import User from '../../../models/User';
import { Role } from '../../../models/Role';
import { UserProject } from '../../../models/UserProject';
import Project from '../../../models/Project';
import { seedDefaultRoles } from '../../../utils/seedDefaultRoles';
import { isRoot, roleLevel } from '../../../utils/effectivePermissions';
import { hasProjectAccess } from '../../projects/permissions/permissionController';

const MIN_PASSWORD_LENGTH = 8;

export const onboardUser = async (req: Request, res: Response) => {
  try {
    // Only these fields are read; anything else in the body is ignored.
    const { name, email, password, role, projectIds = [] } = req.body;

    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim() || typeof password !== 'string') {
      return res.status(400).json({ message: 'Name, email and password are required' });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` });
    }
    if (role !== undefined && role !== null && role !== '' && (typeof role !== 'string' || !mongoose.Types.ObjectId.isValid(role))) {
      return res.status(400).json({ message: 'Invalid role' });
    }
    if (!Array.isArray(projectIds) || projectIds.some((id: unknown) => typeof id !== 'string' || !mongoose.Types.ObjectId.isValid(id))) {
      return res.status(400).json({ message: 'Invalid project list' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({ message: 'User already exists' });
    }

    await seedDefaultRoles();

    const assignedRole = role
      ? await Role.findById(role).select('name level').lean()
      : await Role.findOne({ isDefault: true }).sort({ level: 1 }).select('name level').lean();
    if (!assignedRole) {
      return res.status(400).json({ message: 'Invalid role' });
    }
    // Same rule as changing a user's role: never Root, never at or above the caller's level.
    if (assignedRole.name?.toLowerCase() === 'root') {
      return res.status(403).json({ message: 'Cannot assign the Root role' });
    }
    if (!isRoot(req.user) && (assignedRole.level ?? 0) >= roleLevel(req.user)) {
      return res.status(403).json({ message: 'You cannot assign a role equal to or higher than your own' });
    }

    // The new user may only be given access to projects the caller can access.
    const uniqueProjectIds: string[] = Array.from(new Set(projectIds as string[]));
    for (const projectId of uniqueProjectIds) {
      if (!(await hasProjectAccess(req.user!._id, projectId))) {
        return res.status(403).json({ message: 'You do not have access to one of the selected projects' });
      }
    }

    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role: assignedRole._id
    });

    if (uniqueProjectIds.length) {
      await Promise.all(
        uniqueProjectIds.map((projectId) =>
          UserProject.create({
            userId: user._id,
            projectId,
            accessLevel: 'read',
            assignedBy: req.user!._id
          })
        )
      );
    }

    const result = await User.findById(user._id)
      .populate('role')
      .select('-password');

    res.status(201).json({ message: 'User onboarded successfully', user: result });
  } catch (error: any) {
    res.status(500).json({ message: 'Error onboarding user', error: error.message });
  }
};

export const getOnboardingData = async (req: Request, res: Response) => {
  try {
    const roles = await Role.find({ isActive: true }).select('name description');
    const projects = await Project.find({ status: { $in: ['planning', 'active'] } })
      .select('name description');

    res.json({ roles, projects });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching data', error: error.message });
  }
};

export const getUserWithProjects = async (req: Request, res: Response) => {
  try {
    const { userId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return res.status(400).json({ message: 'Invalid user ID' });
    }

    const user = await User.findById(userId)
      .populate('role')
      .select('-password');
    
    const projects = await UserProject.find({ userId, isActive: true })
      .populate('projectId', 'name description');

    res.json({ user, projects });
  } catch (error: any) {
    res.status(500).json({ message: 'Error fetching user data', error: error.message });
  }
};