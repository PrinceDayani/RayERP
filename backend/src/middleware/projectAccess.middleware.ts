import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import Project from '../models/Project';
import ProjectPermission from '../models/ProjectPermission';
import { logger } from '../utils/logger';
import { hasPermission, isAdmin } from '../utils/effectivePermissions';
import { ADMIN_ROOM } from '../socket/auth.socket';

type AnyUser = {
  _id: mongoose.Types.ObjectId | string;
  role?: any;
};

/** Root, administrators and holders of projects.view_all see every project. */
export const canViewAllProjects = async (user: AnyUser): Promise<boolean> =>
  (await isAdmin(user)) || (await hasPermission(user, 'projects.view_all'));

/** Root, administrators and holders of projects.edit_all may edit or delete any project. */
export const canEditAllProjects = async (user: AnyUser): Promise<boolean> =>
  (await isAdmin(user)) || (await hasPermission(user, 'projects.edit_all'));

export const getAccessibleProjectIdsForUser = async (
  user: AnyUser
): Promise<{ all: boolean; ids: mongoose.Types.ObjectId[] }> => {
  if (!user || !user._id) {
    return { all: false, ids: [] };
  }

  if (await canViewAllProjects(user)) {
    return { all: true, ids: [] };
  }

  const userId = new mongoose.Types.ObjectId(user._id.toString());

  const [ownedOrMember, granted] = await Promise.all([
    Project.find({
      $or: [
        { owner: userId },
        { managers: userId },
        { team: userId }
      ]
    })
      .select('_id')
      .lean(),
    ProjectPermission.find({ user: userId }).select('project').lean()
  ]);

  const idSet = new Map<string, mongoose.Types.ObjectId>();
  for (const p of ownedOrMember) {
    idSet.set(p._id.toString(), p._id);
  }
  for (const pp of granted) {
    if (pp.project) {
      const pid = new mongoose.Types.ObjectId(pp.project.toString());
      idSet.set(pid.toString(), pid);
    }
  }

  return { all: false, ids: Array.from(idSet.values()) };
};

type RoomEmitter = { to: (rooms: string | string[]) => { emit: (event: string, payload: any) => any } };

const refId = (value: any): string | null => {
  const id = value && typeof value === 'object' && value._id ? value._id : value;
  return id ? id.toString() : null;
};

/**
 * Socket rooms allowed to see live events of the given projects: `user-<id>` for each owner,
 * manager and team member, each extra user (task assignee, creator, watchers), and the admin
 * room. A project may be passed as an id or as a document without its membership fields; those
 * are loaded in one query.
 */
const projectAudienceRooms = async (projects: any[], extraUserIds: any[] = []): Promise<string[]> => {
  const userIds = new Set<string>();
  const add = (value: any) => {
    const id = refId(value);
    if (id) userIds.add(id);
  };

  const toLoad: string[] = [];
  for (const project of projects) {
    if (!project) continue;
    if (typeof project === 'object' && (project.owner !== undefined || project.managers !== undefined || project.team !== undefined)) {
      [project.owner, ...(project.managers || []), ...(project.team || [])].forEach(add);
    } else {
      const id = refId(project);
      if (id && mongoose.Types.ObjectId.isValid(id)) toLoad.push(id);
    }
  }
  if (toLoad.length > 0) {
    const loaded = await Project.find({ _id: { $in: toLoad } }).select('owner managers team').lean();
    loaded.forEach((p: any) => [p.owner, ...(p.managers || []), ...(p.team || [])].forEach(add));
  }
  extraUserIds.forEach(add);

  return [ADMIN_ROOM, ...Array.from(userIds).map(id => `user-${id}`)];
};

/** Emits a project event to the project's owner, managers and team, extra users, and administrators. */
export const emitToProjectAudience = async (
  io: RoomEmitter,
  project: any,
  event: string,
  payload: any,
  extraUserIds: any[] = []
): Promise<void> => {
  try {
    io.to(await projectAudienceRooms([project], extraUserIds)).emit(event, payload);
  } catch (error: any) {
    logger.error('Project event emit failed', { event, message: error?.message });
  }
};

/**
 * Emits a task event to the audience of each task's project plus each task's assignee, creator
 * and watchers, and administrators. Tasks may be documents or ids (loaded here).
 */
export const emitToTaskAudience = async (io: RoomEmitter, tasks: any, event: string, payload: any): Promise<void> => {
  try {
    const list: any[] = (Array.isArray(tasks) ? tasks : [tasks]).filter(Boolean);
    const ids = list.filter(t => typeof t !== 'object' || t instanceof mongoose.Types.ObjectId).map(refId);
    const docs = list.filter(t => typeof t === 'object' && !(t instanceof mongoose.Types.ObjectId));
    if (ids.length > 0) {
      const Task = (await import('../models/Task')).default;
      docs.push(...(await Task.find({ _id: { $in: ids } }).select('project assignedTo assignedBy watchers').lean()));
    }
    const extra = docs.flatMap(t => [t.assignedTo, t.assignedBy, ...(t.watchers || [])]);
    io.to(await projectAudienceRooms(docs.map(t => t.project), extra)).emit(event, payload);
  } catch (error: any) {
    logger.error('Task event emit failed', { event, message: error?.message });
  }
};

/**
 * Resolve whether a user may act on a project. Returns null when access is
 * allowed, otherwise the HTTP status and message to reply with, so the project
 * and phase middlewares report failures identically.
 */
export const resolveProjectAccess = async (
  user: AnyUser | undefined,
  projectId: string
): Promise<{ status: number; message: string } | null> => {
  if (!user) {
    return { status: 401, message: 'Authentication required' };
  }

  if (await canViewAllProjects(user)) {
    return null;
  }

  const project = await Project.findById(projectId);
  if (!project) {
    return { status: 404, message: 'Project not found' };
  }

  const userId = user._id.toString();
  const isOwner = project.owner.toString() === userId;
  const isTeamMember = !!project.team?.some(memberId => memberId.toString() === userId);
  const isManager = !!project.managers?.some(managerId => managerId.toString() === userId);

  if (isOwner || isTeamMember || isManager) {
    return null;
  }

  const projectPermission = await ProjectPermission.findOne({ project: projectId, user: user._id });
  if (projectPermission) {
    return null;
  }

  return { status: 403, message: 'Access denied' };
};

export const checkProjectAccess = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const denial = await resolveProjectAccess(req.user, req.params.id);
    if (denial) {
      return res.status(denial.status).json({ success: false, message: denial.message });
    }
    next();
  } catch (error: any) {
    logger.error('Project access middleware error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

/**
 * Access gate for phase-scoped routes (/api/phases/:id). Authorization is
 * inherited from the phase's parent project.
 */
export const checkPhaseAccess = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const ProjectPhase = (await import('../models/ProjectPhase')).default;
    const phase = await ProjectPhase.findById(req.params.id).select('project');
    if (!phase) {
      return res.status(404).json({ success: false, message: 'Phase not found' });
    }

    const denial = await resolveProjectAccess(req.user, phase.project.toString());
    if (denial) {
      return res.status(denial.status).json({ success: false, message: denial.message });
    }
    next();
  } catch (error: any) {
    logger.error('Phase access middleware error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};

export const checkProjectManagementAccess = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = req.user;

    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    if (!(await isAdmin(user))) {
      return res.status(403).json({ success: false, message: 'Access denied' });
    }

    next();
  } catch (error: any) {
    logger.error('Project management access middleware error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Server error' });
  }
};
