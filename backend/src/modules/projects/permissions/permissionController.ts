import { Request, Response } from 'express';
import Project from '../../../models/Project';
import User from '../../../models/User';
import ProjectPermission from '../../../models/ProjectPermission';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { getAccessibleProjectIdsForUser } from '../../../middleware/projectAccess.middleware';

export {
  getProjectPermissions,
  setProjectPermissions,
  removeProjectPermissions,
  getUserProjectPermissions
} from '../../../controllers/projectPermissionController';

export const hasProjectAccess = async (userId: any, projectId: string): Promise<boolean> => {
  try {
    if (!userId || !projectId) return false;

    const user = await User.findById(userId).populate('role');
    if (!user) return false;

    if ((await isAdmin(user)) || (await hasPermission(user, 'projects.view_all'))) return true;

    const project = await Project.findById(projectId).select('owner team managers').lean();
    if (!project) return false;

    const uid = userId.toString();
    if (project.owner?.toString() === uid) return true;
    if (project.team?.some((t: any) => t.toString() === uid)) return true;
    if (project.managers?.some((m: any) => m.toString() === uid)) return true;

    const perm = await ProjectPermission.findOne({ project: projectId, user: userId }).select('_id').lean();
    return !!perm;
  } catch (error: any) {
    logger.error('Project access check failed', { projectId, message: error?.message });
    return false;
  }
};

/** Replies 403 and returns false when the caller cannot access the project. */
export const ensureProjectAccess = async (req: Request, res: Response, projectId: any): Promise<boolean> => {
  if (await hasProjectAccess(req.user?._id, projectId?.toString())) return true;
  res.status(403).json({ message: 'Access denied' });
  return false;
};

/** Filter limiting a project-scoped collection (field `project`) to the caller's accessible projects. */
export const accessibleProjectsFilter = async (user: any): Promise<Record<string, any>> => {
  const access = await getAccessibleProjectIdsForUser(user);
  return access.all ? {} : { project: { $in: access.ids } };
};

/** True when the user owns or manages the project. */
export const isProjectManager = async (userId: any, projectId: any): Promise<boolean> => {
  if (!userId || !projectId) return false;
  const project = await Project.findById(projectId).select('owner managers').lean();
  if (!project) return false;
  const uid = userId.toString();
  return project.owner?.toString() === uid || (project.managers || []).some((m: any) => m.toString() === uid);
};

/**
 * Approval gate for project documents (BOQ, milestone billing, work orders). The approver needs
 * `approvePermission` or must own / manage the project, and may not approve their own submission
 * unless they are an administrator. Returns a refusal message, or null when allowed.
 */
export const checkProjectApproval = async (
  user: any,
  projectId: any,
  approvePermission: string,
  submittedBy?: any
): Promise<string | null> => {
  if (await isAdmin(user)) return null;
  const allowed = (await hasPermission(user, approvePermission)) || (await isProjectManager(user?._id, projectId));
  if (!allowed) return `Approving requires the ${approvePermission} permission or project manager status`;
  if (submittedBy && submittedBy.toString() === user._id.toString()) {
    return 'You cannot approve your own submission';
  }
  return null;
};
