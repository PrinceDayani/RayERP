import { Request, Response } from 'express';
import { logger } from '../../../utils/logger';
import { addZonedDays, parseZonedDay } from '../../../utils/timezoneHelper';

// Request parsing and error replies shared by the quality and safety modules.

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const forbidden = (message = 'You do not have access to this record') => new HttpError(403, message);
export const notFound = (message = 'Not found') => new HttpError(404, message);
export const conflict = (message: string) => new HttpError(409, message);

/** Wraps a handler: HttpErrors become their status, Mongoose validation errors 400, anything else a logged 500. */
export const handle = (label: string, fn: (req: Request, res: Response) => Promise<unknown>) =>
  async (req: Request, res: Response) => {
    try {
      await fn(req, res);
    } catch (error: any) {
      if (res.headersSent) return;
      if (error instanceof HttpError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
      }
      if (error?.name === 'ValidationError' || error?.name === 'CastError') {
        res.status(400).json({ success: false, message: 'Invalid input' });
        return;
      }
      logger.error(`${label} failed`, { path: req.originalUrl, userId: String(req.user?._id ?? ''), message: error?.message });
      res.status(500).json({ success: false, message: `Could not ${label}` });
    }
  };

const OBJECT_ID = /^[a-f\d]{24}$/i;

export const isObjectId = (value: unknown): value is string => typeof value === 'string' && OBJECT_ID.test(value);

export const objectId = (value: unknown, field: string): string => {
  if (!isObjectId(value)) throw badRequest(`${field} must be a valid id`);
  return value;
};

export const optionalObjectId = (value: unknown, field: string): string | undefined =>
  value === undefined || value === null || value === '' ? undefined : objectId(value, field);

/** Id from a route parameter; anything malformed answers 404 like a missing record. */
export const paramId = (req: Request, name = 'id'): string => {
  const value = req.params[name];
  if (!isObjectId(value)) throw notFound();
  return value;
};

export const text = (value: unknown, field: string, max: number, required = false): string | undefined => {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  if (typeof value !== 'string' && typeof value !== 'number') throw badRequest(`${field} must be text`);
  const trimmed = String(value).trim();
  if (!trimmed) {
    if (required) throw badRequest(`${field} is required`);
    return '';
  }
  if (trimmed.length > max) throw badRequest(`${field} must be at most ${max} characters`);
  return trimmed;
};

export const requiredText = (value: unknown, field: string, max: number): string => text(value, field, max, true) as string;

export const num = (
  value: unknown,
  field: string,
  { min, max, integer = false, required = false }: { min?: number; max?: number; integer?: boolean; required?: boolean } = {}
): number | undefined => {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) throw badRequest(`${field} must be a number`);
  if (integer && !Number.isInteger(n)) throw badRequest(`${field} must be a whole number`);
  if (min !== undefined && n < min) throw badRequest(`${field} must be at least ${min}`);
  if (max !== undefined && n > max) throw badRequest(`${field} must be at most ${max}`);
  return n;
};

export const oneOf = <T extends string>(value: unknown, allowed: readonly T[], field: string): T => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw badRequest(`${field} must be one of ${allowed.join(', ')}`);
  }
  return value as T;
};

export const optionalOneOf = <T extends string>(value: unknown, allowed: readonly T[], field: string): T | undefined =>
  value === undefined || value === null || value === '' ? undefined : oneOf(value, allowed, field);

/** A calendar day (YYYY-MM-DD, or any date) stored as midnight in APP_TIMEZONE. */
export const day = (value: unknown, field: string, required = false): Date | undefined => {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  const parsed = parseZonedDay(value);
  if (!parsed) throw badRequest(`${field} must be a date`);
  return parsed;
};

/** An instant, sent as an ISO date-time string. */
export const dateTime = (value: unknown, field: string, required = false): Date | undefined => {
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`${field} is required`);
    return undefined;
  }
  const parsed = typeof value === 'string' ? new Date(value) : null;
  if (!parsed || isNaN(parsed.getTime())) throw badRequest(`${field} must be an ISO date-time`);
  return parsed;
};

export const list = (value: unknown, field: string, maxItems: number): unknown[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest(`${field} must be a list`);
  if (value.length > maxItems) throw badRequest(`${field} can have at most ${maxItems} entries`);
  return value;
};

export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 100;

export const pageOf = (req: Request) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const requested = Number.parseInt(String(req.query.limit ?? DEFAULT_PAGE_SIZE), 10) || DEFAULT_PAGE_SIZE;
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, requested));
  return { page, limit, skip: (page - 1) * limit };
};

export const paged = (res: Response, data: unknown[], total: number, page: { page: number; limit: number }) =>
  res.json({ success: true, data, pagination: { page: page.page, limit: page.limit, total, pages: Math.ceil(total / page.limit) } });

/** A query-string value as a plain string, or undefined. Arrays and objects are refused. */
export const queryString = (req: Request, name: string): string | undefined => {
  const value = req.query[name];
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string') throw badRequest(`${name} must be a single value`);
  return value;
};

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Optional from/to day range on a date field, from ?from=YYYY-MM-DD&to=YYYY-MM-DD (to is inclusive). */
export const dayRange = (req: Request, field: string): Record<string, unknown> => {
  const from = day(queryString(req, 'from'), 'from');
  const to = day(queryString(req, 'to'), 'to');
  if (!from && !to) return {};
  const range: Record<string, Date> = {};
  if (from) range.$gte = from;
  if (to) range.$lt = addZonedDays(to, 1);
  return { [field]: range };
};
