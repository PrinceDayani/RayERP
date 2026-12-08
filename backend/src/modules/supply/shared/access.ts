import mongoose, { ClientSession, Types } from 'mongoose';
import Project from '../../../models/Project';
import ProjectPermission from '../../../models/ProjectPermission';
import { hasAnyPermission, hasPermission, isAdmin } from '../../../utils/effectivePermissions';
import { hasProjectAccess } from '../../projects/permissions/permissionController';
import InventoryStore from '../stores/InventoryStore';
import { forbidden } from './http';

export type ProjectScope = 'all' | Types.ObjectId[];

/**
 * Projects whose supply records the user may see. Holders of the module's manage permission,
 * administrators and projects.view_all see every project; others see the projects they own,
 * manage, belong to, or hold an explicit project permission on.
 */
export const projectScope = async (user: any, managePermission: string | string[]): Promise<ProjectScope> => {
  const manage = Array.isArray(managePermission) ? managePermission : [managePermission];
  if ((await hasAnyPermission(user, [...manage, 'projects.view_all'])) || (await isAdmin(user))) {
    return 'all';
  }
  const [projects, grants] = await Promise.all([
    Project.find({ $or: [{ owner: user._id }, { managers: user._id }, { team: user._id }] }).select('_id').lean(),
    ProjectPermission.find({ user: user._id }).select('project').lean()
  ]);
  const ids = new Map<string, Types.ObjectId>();
  projects.forEach(p => ids.set(String(p._id), p._id as Types.ObjectId));
  grants.forEach(g => ids.set(String(g.project), g.project as Types.ObjectId));
  return Array.from(ids.values());
};

export const inScope = (scope: ProjectScope, projectId: unknown) =>
  scope === 'all' || (projectId !== undefined && projectId !== null && scope.some(id => String(id) === String(projectId)));

/** Mongo filter on a document's project field: unrestricted, or only the projects in scope (optionally also no project). */
export const projectFilter = (scope: ProjectScope, field = 'project', allowNone = false): Record<string, unknown> => {
  if (scope === 'all') return {};
  return allowNone ? { $or: [{ [field]: { $in: scope } }, { [field]: null }] } : { [field]: { $in: scope } };
};

/** Throws 403 unless the user holds a manage permission or has access to the project. */
export const assertProjectAccess = async (user: any, projectId: unknown, managePermission: string | string[]) => {
  if (!projectId) return;
  if (await hasAnyPermission(user, Array.isArray(managePermission) ? managePermission : [managePermission])) return;
  if (!(await hasProjectAccess(user._id, String(projectId)))) throw forbidden('You do not have access to this project');
};

/** Store filter: manage permission sees every store; others see central stores, their own and those of their projects. */
export const storeFilter = async (user: any): Promise<Record<string, unknown>> => {
  const scope = await projectScope(user, 'inventory.manage');
  if (scope === 'all') return {};
  return { $or: [{ project: null }, { project: { $in: scope } }, { storekeeper: user._id }] };
};

/**
 * A filter value for a document's store field: the requested store when the user may see it,
 * otherwise every store they may see. Undefined means no restriction.
 */
export const storeCondition = async (user: any, requested?: Types.ObjectId): Promise<unknown> => {
  const filter = await storeFilter(user);
  if (!Object.keys(filter).length) return requested;
  const visible: Types.ObjectId[] = await InventoryStore.find(filter).distinct('_id');
  if (!requested) return { $in: visible };
  return visible.some(id => String(id) === String(requested)) ? requested : { $in: [] };
};

export const canUseStore = async (user: any, store: { project?: unknown; storekeeper?: unknown }) => {
  if (await hasPermission(user, 'inventory.manage')) return true;
  if (store.storekeeper && String(store.storekeeper) === String(user._id)) return true;
  if (!store.project) return true;
  return hasProjectAccess(user._id, String(store.project));
};

export const assertStoreAccess = async (user: any, store: { project?: unknown; storekeeper?: unknown }) => {
  if (!(await canUseStore(user, store))) throw forbidden('You do not have access to this store');
};

/** Runs work in a MongoDB transaction, retried on transient errors; the callback must only touch the database. */
export const inTransaction = async <T>(work: (session: ClientSession) => Promise<T>): Promise<T> => {
  const session = await mongoose.startSession();
  try {
    let result: T | undefined;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result as T;
  } finally {
    await session.endSession();
  }
};
