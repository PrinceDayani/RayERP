import { Response } from 'express';
import mongoose, { ClientSession } from 'mongoose';
import { GlPostingError } from '../../../utils/glPosting';
import { logger } from '../../../utils/logger';
import { zonedTimeToUtc } from '../../../utils/timezoneHelper';

export class PayrollError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
    this.name = 'PayrollError';
  }
}

const OBJECT_ID = /^[a-f\d]{24}$/i;
const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

export const isObjectId = (value: unknown): value is string => typeof value === 'string' && OBJECT_ID.test(value);

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const periodLabel = (year: number, month: number): string => `${MONTH_NAMES[month - 1]} ${year}`;

/** Rounds to paise. */
export const paise = (value: number): number => Math.round((Number(value) || 0) * 100) / 100;

/** A non-negative amount of at most `max` rupees, rounded to paise; null when invalid. */
export const parseAmount = (value: unknown, max = 100_000_000): number | null => {
  if (value === undefined || value === null || value === '') return 0;
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) return null;
  return paise(n);
};

/** A trimmed string of at most `max` characters; undefined when blank, null when not a string. */
export const parseText = (value: unknown, max: number): string | undefined | null => {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length > max) return null;
  return trimmed || undefined;
};

export const parseYearMonth = (year: unknown, month: unknown): { year: number; month: number } | null => {
  const y = Number(year);
  const m = Number(month);
  if (!Number.isInteger(y) || y < 2000 || y > 2100 || !Number.isInteger(m) || m < 1 || m > 12) return null;
  return { year: y, month: m };
};

/** YYYY-MM-DD of a valid calendar day, or null. */
export const parseDayKey = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const key = value.trim();
  const m = key.match(DAY_KEY);
  if (!m) return null;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return date.toISOString().slice(0, 10) === key ? key : null;
};

export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

const pad = (n: number) => String(n).padStart(2, '0');

export const monthStartKey = (year: number, month: number): string => `${year}-${pad(month)}-01`;
export const monthEndKey = (year: number, month: number): string => `${year}-${pad(month)}-${pad(daysInMonth(year, month))}`;

/** UTC midnight of a YYYY-MM-DD key, the storage form for calendar days in this module. */
export const keyToDate = (key: string): Date => new Date(`${key}T00:00:00.000Z`);
export const dateToKey = (date: Date): string => date.toISOString().slice(0, 10);

/** Noon in the business timezone on a calendar day: the journal date for payroll postings. */
export const journalDate = (key: string): Date => {
  const [y, m, d] = key.split('-').map(Number);
  return zonedTimeToUtc(y, m, d, 12, 0);
};

export const nextKey = (key: string): string => {
  const d = keyToDate(key);
  d.setUTCDate(d.getUTCDate() + 1);
  return dateToKey(d);
};

/** Month index for ordering periods: year * 12 + month. */
export const periodIndex = (year: number, month: number): number => year * 12 + month;

export const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const pageParams = (query: Record<string, unknown>, defaultLimit = 50, maxLimit = 100) => {
  const page = Math.max(1, parseInt(String(query.page ?? '1'), 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(String(query.limit ?? defaultLimit), 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
};

export const pagination = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  pages: Math.max(1, Math.ceil(total / limit)),
});

/**
 * Runs `work` in a MongoDB transaction, committing on success and aborting on any throw.
 * The driver retries the whole callback on transient errors, so `work` must be repeatable.
 */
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

/** Sends known payroll / GL errors with their status; logs and hides anything else. */
export const sendError = (res: Response, error: any, context: string, fallback: string) => {
  if (error instanceof PayrollError || error instanceof GlPostingError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  if (error?.code === 11000) {
    return res.status(409).json({ success: false, message: 'A record with the same key already exists' });
  }
  logger.error(context, { message: error?.message, name: error?.name });
  return res.status(500).json({ success: false, message: fallback });
};

/** Indian-style amount for documents: 1,23,456.00 */
export const formatAmount = (value: number): string =>
  (Number(value) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
  'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

const belowHundred = (n: number): string => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);

const belowThousand = (n: number): string => {
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  return [hundreds ? `${ONES[hundreds]} Hundred` : '', rest ? belowHundred(rest) : ''].filter(Boolean).join(' ');
};

/** Rupees in words with the Indian grouping (lakh, crore): "Rupees One Lakh Twenty Thousand Only". */
export const amountInWords = (value: number): string => {
  const rupees = Math.floor(Math.abs(value));
  const paiseValue = Math.round((Math.abs(value) - rupees) * 100);
  const parts: string[] = [];
  let n = rupees;
  const crore = Math.floor(n / 10_000_000); n %= 10_000_000;
  const lakh = Math.floor(n / 100_000); n %= 100_000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${belowThousand(crore)} Crore`);
  if (lakh) parts.push(`${belowHundred(lakh)} Lakh`);
  if (thousand) parts.push(`${belowHundred(thousand)} Thousand`);
  if (n) parts.push(belowThousand(n));
  const words = parts.length ? parts.join(' ') : 'Zero';
  return `Rupees ${words}${paiseValue ? ` and ${belowHundred(paiseValue)} Paise` : ''} Only`;
};

/**
 * One CSV field, quoted when it holds a comma, quote or line break. Text that a spreadsheet would
 * run as a formula (leading =, +, @, or - not followed by a digit) is prefixed with an apostrophe.
 */
export const csvField = (value: unknown): string => {
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[=+@\t\r]/.test(text) || /^-(?![\d.])/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

export const csvRow = (values: unknown[]): string => values.map(csvField).join(',');
