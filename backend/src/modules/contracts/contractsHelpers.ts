import { Request, RequestHandler } from 'express';
import mongoose, { ClientSession, Types } from 'mongoose';
import { GlPostingError, SystemAccountKey, getSystemAccountId } from '../../utils/glPosting';
import { isAdmin } from '../../utils/effectivePermissions';
import { hasProjectAccess } from '../projects/permissions/permissionController';
import { logger } from '../../utils/logger';

export const CONTRACT_PERMISSIONS = {
  MEASURE: 'measurements.record',
  VERIFY: 'measurements.verify',
  RA_MANAGE: 'rabills.manage',
  RA_APPROVE: 'rabills.approve',
  SUB_MANAGE: 'subcontract.manage',
  SUB_APPROVE: 'subcontract.approve',
  LABOUR: 'labour.record'
} as const;

/** An error with an HTTP status and a message safe to show the user. */
export class ContractError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'ContractError';
  }
}

export const badRequest = (message: string) => new ContractError(400, message);
export const notFound = (what: string) => new ContractError(404, `${what} not found`);
export const conflict = (message: string) => new ContractError(409, message);
export const forbidden = (message = 'You do not have access to this record') => new ContractError(403, message);

/** Wraps a controller so known errors become 4xx replies and anything else a logged 500. */
export const handler = (label: string, fn: (req: Request, res: any) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      await fn(req, res);
    } catch (error: any) {
      if (error instanceof ContractError || error instanceof GlPostingError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
      }
      if (error?.code === 11000) {
        res.status(409).json({ success: false, message: 'Another document was saved at the same time; please retry' });
        return;
      }
      if (error?.name === 'ValidationError') {
        res.status(400).json({ success: false, message: error.message });
        return;
      }
      logger.error(`Contracts: ${label} failed`, { name: error?.name, message: error?.message, userId: String(req.user?._id ?? '') });
      res.status(500).json({ success: false, message: `Could not ${label}` });
    }
  };

const OBJECT_ID = /^[a-f\d]{24}$/i;

export const isObjectId = (value: unknown): value is string => typeof value === 'string' && OBJECT_ID.test(value);

export const objectId = (value: unknown, field: string): Types.ObjectId => {
  if (value instanceof Types.ObjectId) return value;
  if (!isObjectId(value)) throw badRequest(`${field} must be a valid id`);
  return new Types.ObjectId(value);
};

export const optionalObjectId = (value: unknown, field: string): Types.ObjectId | undefined =>
  value === undefined || value === null || value === '' ? undefined : objectId(value, field);

/** Route id that 404s rather than 400s when malformed, so ids are not probed. */
export const paramId = (req: Request, what: string, key = 'id'): Types.ObjectId => {
  const value = req.params[key];
  if (!isObjectId(value)) throw notFound(what);
  return new Types.ObjectId(value);
};

export const text = (value: unknown, field: string, max: number, required = false): string | undefined => {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw badRequest(`${field} must be text`);
  const trimmed = String(value).trim();
  if (!trimmed) {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  if (trimmed.length > max) throw badRequest(`${field} must be at most ${max} characters`);
  return trimmed;
};

const toNumber = (value: unknown): number =>
  typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;

export const positiveNumber = (value: unknown, field: string, max = 1e12): number => {
  const n = toNumber(value);
  if (!Number.isFinite(n) || n <= 0 || n > max) throw badRequest(`${field} must be a number above 0`);
  return n;
};

export const nonNegative = (value: unknown, field: string, max = 1e12): number => {
  const n = toNumber(value);
  if (!Number.isFinite(n) || n < 0 || n > max) throw badRequest(`${field} must be a number of 0 or more`);
  return n;
};

/** Absent values give the fallback; present ones must be a number from 0 to max. */
export const numberOr = (value: unknown, field: string, fallback: number, max = 1e12): number =>
  value === undefined || value === null || value === '' ? fallback : nonNegative(value, field, max);

export const percent = (value: unknown, field: string, fallback: number): number => numberOr(value, field, fallback, 100);

export const oneOf = <T extends string>(value: unknown, allowed: readonly T[], field: string): T => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) throw badRequest(`${field} must be one of ${allowed.join(', ')}`);
  return value as T;
};

/** A business date: not more than a day ahead, not before 2000. */
export const businessDate = (value: unknown, field: string, required = true): Date | undefined => {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(String(value));
  if (isNaN(date.getTime())) throw badRequest(`${field} must be a date`);
  if (date.getFullYear() < 2000) throw badRequest(`${field} is too far in the past`);
  if (date.getTime() > Date.now() + 24 * 3600 * 1000) throw badRequest(`${field} cannot be in the future`);
  return date;
};

/** A [from, to] period of business dates; `to` is extended to the end of its day. */
export const period = (fromValue: unknown, toValue: unknown): { from: Date; to: Date } => {
  const from = businessDate(fromValue, 'periodFrom')!;
  const to = businessDate(toValue, 'periodTo')!;
  const end = new Date(to);
  end.setUTCHours(23, 59, 59, 999);
  if (from.getTime() > end.getTime()) throw badRequest('periodFrom must be on or before periodTo');
  return { from, to: end };
};

/** Free-text deduction lines: [{ description, amount }], at most 20. */
export const deductionLines = (value: unknown, field: string): { description: string; amount: number }[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest(`${field} must be a list`);
  if (value.length > 20) throw badRequest(`${field} can have at most 20 lines`);
  return value
    .map((row, index) => {
      if (typeof row !== 'object' || row === null) throw badRequest(`${field} line ${index + 1} is not valid`);
      return {
        description: text((row as any).description, `${field} line ${index + 1} description`, 200, true)!,
        amount: nonNegative((row as any).amount, `${field} line ${index + 1} amount`)
      };
    })
    .filter(row => row.amount > 0);
};

export const pagination = (req: Request) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const requested = Number.parseInt(String(req.query.limit ?? '50'), 10) || 50;
  const limit = Math.min(100, Math.max(1, requested));
  return { page, limit, skip: (page - 1) * limit };
};

export const sendPage = (res: any, items: unknown[], total: number, page: number, limit: number) =>
  res.json({ success: true, data: items, pagination: { page, limit, total, pages: Math.ceil(total / limit) } });

export const queryEnum = <T extends string>(req: Request, key: string, allowed: readonly T[]): T | undefined => {
  const value = req.query[key];
  if (value === undefined || value === '' || value === 'all') return undefined;
  return oneOf(value, allowed, key);
};

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const round3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;

export const sameId = (a: unknown, b: unknown) =>
  a !== undefined && a !== null && b !== undefined && b !== null && String(a) === String(b);

/** Throws 403 unless the caller can access the project. */
export const assertProjectAccess = async (user: any, projectId: unknown) => {
  if (!projectId || !(await hasProjectAccess(user?._id, String(projectId)))) throw forbidden('You do not have access to this project');
};

/** The required ?project= of a list request, checked for access. */
export const requiredProject = async (req: Request): Promise<Types.ObjectId> => {
  const project = objectId(req.query.project, 'project');
  await assertProjectAccess(req.user, project);
  return project;
};

/**
 * Refuses a decision on a document the caller prepared, unless they are an administrator.
 * `actors` are the people who recorded or submitted it.
 */
export const assertNotOwnSubmission = async (user: any, actors: unknown[], what: string) => {
  if (actors.some(actor => sameId(actor, user?._id)) && !(await isAdmin(user))) {
    throw forbidden(`You cannot ${what} a document you prepared or submitted`);
  }
};

/**
 * Creates (on first use) and caches the system accounts a posting will use, outside any
 * transaction. getSystemAccountId caches the id it upserts; done inside a transaction that then
 * aborts or retries, the cache would keep the id of an account that was rolled back.
 */
export const ensureSystemAccounts = async (keys: SystemAccountKey[]) => {
  await Promise.all(Array.from(new Set(keys)).map(key => getSystemAccountId(key)));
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

/** Work-order statuses under which work can be measured and billed. */
export const WO_BILLABLE_STATUSES = ['approved', 'issued', 'in-progress', 'completed'];

/** Payment method to the GL account it moves: cash through CASH, everything else through BANK. */
export const cashAccount = (method?: string) => (method === 'cash' ? 'CASH' as const : 'BANK' as const);
