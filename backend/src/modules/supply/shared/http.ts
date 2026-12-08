import { Request, Response, RequestHandler } from 'express';
import { Types } from 'mongoose';
import { GlPostingError } from '../../../utils/glPosting';
import { logger } from '../../../utils/logger';

/** An error with an HTTP status and a message safe to show the user. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string) => new HttpError(400, message);
export const notFound = (what: string) => new HttpError(404, `${what} not found`);
export const conflict = (message: string) => new HttpError(409, message);
export const forbidden = (message = 'You do not have access to this record') => new HttpError(403, message);

/** Wraps a controller so thrown HttpError / GlPostingError become 4xx replies and anything else a logged 500. */
export const handler = (label: string, fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      await fn(req, res);
    } catch (error: any) {
      if (error instanceof HttpError || error instanceof GlPostingError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
      }
      if (error?.code === 11000) {
        res.status(409).json({ success: false, message: 'A record with the same code or number already exists' });
        return;
      }
      if (error?.name === 'ValidationError') {
        res.status(400).json({ success: false, message: error.message });
        return;
      }
      logger.error(`Supply: ${label} failed`, { name: error?.name, message: error?.message, userId: String(req.user?._id ?? '') });
      res.status(500).json({ success: false, message: `Could not ${label}` });
    }
  };

const OBJECT_ID = /^[a-f\d]{24}$/i;

export const isObjectId = (value: unknown): value is string => typeof value === 'string' && OBJECT_ID.test(value);

export const objectId = (value: unknown, field: string): Types.ObjectId => {
  if (!isObjectId(value)) throw badRequest(`${field} must be a valid id`);
  return new Types.ObjectId(value);
};

export const optionalObjectId = (value: unknown, field: string): Types.ObjectId | undefined =>
  value === undefined || value === null || value === '' ? undefined : objectId(value, field);

export const paramId = (req: Request, what: string): Types.ObjectId => {
  if (!isObjectId(req.params.id)) throw notFound(what);
  return new Types.ObjectId(req.params.id);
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

export const nonNegativeNumber = (value: unknown, field: string, max = 1e12): number => {
  const n = toNumber(value);
  if (!Number.isFinite(n) || n < 0 || n > max) throw badRequest(`${field} must be a number of 0 or more`);
  return n;
};

export const optionalNonNegative = (value: unknown, field: string): number | undefined =>
  value === undefined || value === null || value === '' ? undefined : nonNegativeNumber(value, field);

/** A business date: not more than a day ahead, not before 2000. Defaults to now. */
export const businessDate = (value: unknown, field: string, fallbackNow = true): Date | undefined => {
  if (value === undefined || value === null || value === '') return fallbackNow ? new Date() : undefined;
  const date = new Date(String(value));
  if (isNaN(date.getTime())) throw badRequest(`${field} must be a date`);
  if (date.getFullYear() < 2000) throw badRequest(`${field} is too far in the past`);
  if (date.getTime() > Date.now() + 24 * 3600 * 1000) throw badRequest(`${field} cannot be in the future`);
  return date;
};

/** A planning date such as a delivery or validity date; may be in the future. */
export const optionalDate = (value: unknown, field: string): Date | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const date = new Date(String(value));
  if (isNaN(date.getTime()) || date.getFullYear() < 2000 || date.getFullYear() > 2100) throw badRequest(`${field} must be a date`);
  return date;
};

export const oneOf = <T extends string>(value: unknown, allowed: readonly T[], field: string): T => {
  if (typeof value !== 'string' || !allowed.includes(value as T)) throw badRequest(`${field} must be one of ${allowed.join(', ')}`);
  return value as T;
};

export const lineArray = (value: unknown, field: string, max = 100): any[] => {
  if (!Array.isArray(value) || value.length === 0) throw badRequest(`${field} needs at least one line`);
  if (value.length > max) throw badRequest(`${field} can have at most ${max} lines`);
  value.forEach((entry, index) => {
    if (typeof entry !== 'object' || entry === null) throw badRequest(`${field} line ${index + 1} is not valid`);
  });
  return value;
};

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** ?q= as a case-insensitive, escaped regex, or undefined. */
export const searchRegex = (value: unknown): RegExp | undefined => {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  return new RegExp(escapeRegex(value.trim().slice(0, 60)), 'i');
};

export const pagination = (req: Request) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const requested = Number.parseInt(String(req.query.limit ?? '50'), 10) || 50;
  const limit = Math.min(100, Math.max(1, requested));
  return { page, limit, skip: (page - 1) * limit };
};

export const queryId = (req: Request, key: string): Types.ObjectId | undefined => {
  const value = req.query[key];
  if (value === undefined || value === '') return undefined;
  if (!isObjectId(value)) throw badRequest(`${key} must be a valid id`);
  return new Types.ObjectId(value);
};

export const queryEnum = <T extends string>(req: Request, key: string, allowed: readonly T[]): T | undefined => {
  const value = req.query[key];
  if (value === undefined || value === '') return undefined;
  return oneOf(value, allowed, key);
};

export const sameId = (a: unknown, b: unknown) => a !== undefined && a !== null && b !== undefined && b !== null && String(a) === String(b);
