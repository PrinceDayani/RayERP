import { Request, Response } from 'express';
import mongoose, { ClientSession, Types } from 'mongoose';
import Project from '../../models/Project';
import ProjectPermission from '../../models/ProjectPermission';
import EquipmentDeployment from './EquipmentDeployment';
import Equipment from './Equipment';
import { hasPermission, isAdmin } from '../../utils/effectivePermissions';
import { hasProjectAccess } from '../projects/permissions/permissionController';
import { GlPostingError } from '../../utils/glPosting';
import { jobPeriod } from '../../utils/jobLock';
import { zonedTimeToUtc } from '../../utils/timezoneHelper';
import { logger } from '../../utils/logger';

export const PLANT_PERMISSIONS = {
  VIEW: 'equipment.view',
  MANAGE: 'equipment.manage',
  LOG: 'equipment.log',
  APPROVE: 'equipment.approve'
} as const;

export class PlantError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'PlantError';
  }
}

const OBJECT_ID = /^[a-f0-9]{24}$/i;
export const isId = (value: unknown): value is string => typeof value === 'string' && OBJECT_ID.test(value);
export const toId = (value: string | Types.ObjectId) => new Types.ObjectId(String(value));

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** A real calendar day written YYYY-MM-DD. */
export const isDay = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const m = value.match(DAY);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
};

export const isMonth = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

/** Today in APP_TIMEZONE, as YYYY-MM-DD. */
export const today = (): string => jobPeriod('day');

const DAY_MS = 86400000;
const dayToUtc = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
export const addDays = (day: string, n: number): string => new Date(dayToUtc(day) + n * DAY_MS).toISOString().slice(0, 10);
/** Calendar days from `from` to `to`, both included. */
export const daysInclusive = (from: string, to: string): number => Math.round((dayToUtc(to) - dayToUtc(from)) / DAY_MS) + 1;
/** Days in the month of a YYYY-MM or YYYY-MM-DD value. */
export const daysInMonth = (value: string): number => {
  const [y, m] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

/**
 * Noon in APP_TIMEZONE on the day. It is the same calendar day whether the server clock runs in
 * UTC or IST, so a journal dated from it lands in the intended accounting period.
 */
export const postingDate = (day: string): Date => {
  const [y, m, d] = day.split('-').map(Number);
  return zonedTimeToUtc(y, m, d, 12, 0);
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round4 = (n: number) => Math.round((n + Number.EPSILON) * 10000) / 10000;

/** A non-negative number up to `max`. Absent values give {}; invalid ones an error message. */
export const readAmount = (value: unknown, label: string, max = 1e12): { value?: number; error?: string } => {
  if (value === undefined || value === null || value === '') return {};
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) return { error: `${label} must be a number from 0 to ${max}` };
  return { value: n };
};

export const readText = (value: unknown, max: number): string => String(value ?? '').trim().slice(0, max);

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const pageParams = (req: Request) => {
  const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit ?? '50'), 10) || 50));
  return { page, limit, skip: (page - 1) * limit };
};

export const sendPage = (res: Response, items: unknown[], total: number, page: number, limit: number) =>
  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });

/** Responds to a failed request: known errors with their status, anything else logged as 500. */
export const fail = (res: Response, error: any, fallback: string, context: Record<string, unknown> = {}) => {
  if (error instanceof PlantError || error instanceof GlPostingError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  if (error?.code === 11000) return res.status(409).json({ success: false, message: 'A record with the same key already exists' });
  if (error?.name === 'ValidationError') return res.status(400).json({ success: false, message: error.message });
  logger.error(fallback, { ...context, message: error?.message });
  return res.status(500).json({ success: false, message: fallback });
};

/** Runs [fn] in a MongoDB transaction and returns its result. */
export const inTransaction = async <T>(fn: (session: ClientSession) => Promise<T>): Promise<T> => {
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
};

export const canManage = (user: any) => hasPermission(user, PLANT_PERMISSIONS.MANAGE);

/**
 * Projects whose plant data the user may see. Null means unrestricted: equipment.manage, an
 * administrator, or projects.view_all. Otherwise the projects the user owns, manages, is on, or
 * holds a ProjectPermission for (the same rule as hasProjectAccess).
 */
export const projectScope = async (user: any): Promise<Types.ObjectId[] | null> => {
  if ((await canManage(user)) || (await isAdmin(user)) || (await hasPermission(user, 'projects.view_all'))) return null;
  const uid = user._id;
  const [own, granted] = await Promise.all([
    Project.find({ $or: [{ owner: uid }, { team: uid }, { managers: uid }] }).distinct('_id'),
    ProjectPermission.find({ user: uid }).distinct('project')
  ]);
  const ids = new Map<string, Types.ObjectId>();
  [...own, ...granted].forEach(id => ids.set(String(id), toId(String(id))));
  return Array.from(ids.values());
};

/**
 * The value for a `project` filter: the requested project when the scope allows it, the scope
 * itself when none was requested, or undefined when unrestricted.
 */
export const projectFilter = (scope: Types.ObjectId[] | null, requested?: unknown) => {
  if (requested !== undefined && requested !== '') {
    if (!isId(requested)) throw new PlantError(400, 'Invalid project id');
    if (scope && !scope.some(id => id.equals(requested))) return { $in: [] as Types.ObjectId[] };
    return toId(requested);
  }
  return scope ? { $in: scope } : undefined;
};

/** Throws 403 unless the user holds equipment.manage or has access to the project. */
export const assertProjectAccess = async (user: any, projectId: unknown) => {
  if (await canManage(user)) return;
  if (!(await hasProjectAccess(user._id, String(projectId)))) {
    throw new PlantError(403, 'You do not have access to this project');
  }
};

/** The deployment of the machine covering `day` (optionally on one project), if any. */
export const deploymentOn = (equipmentId: unknown, day: string, session?: ClientSession, projectId?: unknown) =>
  EquipmentDeployment.findOne({
    equipment: equipmentId,
    ...(projectId ? { project: projectId } : {}),
    fromDate: { $lte: day },
    $or: [{ toDate: null }, { toDate: { $gte: day } }]
  })
    .session(session || null)
    .lean();

/**
 * Brings an available or deployed machine's status in line with its deployments: deployed while
 * a deployment covers today, available otherwise. Breakdown, maintenance and disposed statuses
 * are left alone; those change through their own actions.
 */
export const syncDeploymentStatus = async (equipmentId: unknown, session?: ClientSession) => {
  const equipment = await Equipment.findById(equipmentId).select('status currentDeployment').session(session || null);
  if (!equipment || !['available', 'deployed'].includes(equipment.status)) return;
  const current = await deploymentOn(equipmentId, today(), session);
  equipment.status = current ? 'deployed' : 'available';
  equipment.currentDeployment = current ? (current._id as Types.ObjectId) : null;
  if (equipment.isModified()) await equipment.save({ session });
};

/** The status a machine returns to after a breakdown or maintenance hold ends. */
export const returnToService = async (equipmentId: unknown, session?: ClientSession) => {
  const current = await deploymentOn(equipmentId, today(), session);
  return current
    ? { status: 'deployed' as const, currentDeployment: current._id as Types.ObjectId }
    : { status: 'available' as const, currentDeployment: null };
};
