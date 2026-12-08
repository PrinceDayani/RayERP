import { Types } from 'mongoose';
import Project from '../../../models/Project';
import ProjectPermission from '../../../models/ProjectPermission';
import { hasProjectAccess } from '../../projects/permissions/permissionController';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';
import { badRequest, notFound } from './http';

// Project scoping for quality and safety records. Holders of the module's *.manage permission see
// every project; everyone else sees the projects they can open (owner, manager, team member, a
// ProjectPermission grant, an administrator, or projects.view_all), mirroring hasProjectAccess.

export type ProjectScope = 'all' | Types.ObjectId[];

export const accessibleProjectIds = async (user: any): Promise<ProjectScope> => {
  if ((await isAdmin(user)) || (await hasPermission(user, 'projects.view_all'))) return 'all';
  const uid = user._id;
  const [projects, grants] = await Promise.all([
    Project.find({ $or: [{ owner: uid }, { managers: uid }, { team: uid }] }).select('_id').lean(),
    ProjectPermission.find({ user: uid }).select('project').lean()
  ]);
  const ids = new Map<string, Types.ObjectId>();
  projects.forEach(p => ids.set(String(p._id), p._id as Types.ObjectId));
  grants.forEach(g => ids.set(String(g.project), g.project as Types.ObjectId));
  return [...ids.values()];
};

export const projectScope = async (user: any, managePermission: string): Promise<ProjectScope> =>
  (await hasPermission(user, managePermission)) ? 'all' : accessibleProjectIds(user);

/**
 * Mongo filter on [field] for a listing: the requested project (which must be in scope), or every
 * project in scope. Records without a project are only listed for 'all' scopes.
 */
export const projectFilter = async (
  user: any,
  managePermission: string,
  requested: string | undefined,
  field = 'project'
): Promise<Record<string, unknown>> => {
  const scope = await projectScope(user, managePermission);
  if (requested) {
    if (!Types.ObjectId.isValid(requested)) throw badRequest('project must be a valid id');
    if (scope !== 'all' && !scope.some(id => String(id) === requested)) return { [field]: { $in: [] } };
    return { [field]: new Types.ObjectId(requested) };
  }
  return scope === 'all' ? {} : { [field]: { $in: scope } };
};

/** True when the user may work with records of [projectId] in this module. */
export const canUseProject = async (user: any, projectId: unknown, managePermission: string): Promise<boolean> => {
  if (await hasPermission(user, managePermission)) return true;
  if (!projectId) return false;
  return hasProjectAccess(user._id, String(projectId));
};

/**
 * Refuses a record the user may not see. Out-of-scope records answer 404, so ids of other
 * projects' records are not confirmed.
 */
export const assertProjectAccess = async (user: any, projectId: unknown, managePermission: string): Promise<void> => {
  if (!(await canUseProject(user, projectId, managePermission))) throw notFound();
};

/** The project for a new record: it must exist and the user must have access to it. */
export const requireProject = async (user: any, projectId: string, managePermission: string) => {
  const project = await Project.findById(projectId).select('name owner managers team').lean();
  if (!project) throw badRequest('Project not found');
  if (!(await canUseProject(user, projectId, managePermission))) throw badRequest('You do not have access to this project');
  return project;
};
