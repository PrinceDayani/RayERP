import os from 'os';
import mongoose, { Schema } from 'mongoose';
import { logger } from './logger';
import { appTimezone } from './timezoneHelper';

// One document per job run, keyed by job name and period. Whichever server instance claims it
// first runs the job; the others skip that period.
interface IJobLock {
  _id: string;
  job: string;
  period: string;
  owner: string;
  lockedAt: Date;
  expiresAt: Date;
}

const jobLockSchema = new Schema<IJobLock>(
  {
    _id: { type: String, required: true },
    job: { type: String, required: true },
    period: { type: String, required: true },
    owner: { type: String, required: true },
    lockedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true }
  },
  { collection: 'joblocks', versionKey: false }
);

// Expired claims are removed by MongoDB; an expired claim can also be taken over directly.
jobLockSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const JobLock = mongoose.models.JobLock || mongoose.model<IJobLock>('JobLock', jobLockSchema);

const INSTANCE_ID = `${os.hostname()}:${process.pid}`;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Period label in APP_TIMEZONE: "2026-12-07" (day), "2026-12-07T09" (hour) or
 * "2026-12-07T09:30" (minute).
 */
export const jobPeriod = (unit: 'day' | 'hour' | 'minute', at: Date = new Date()): string => {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: appTimezone(),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    })
      .formatToParts(at)
      .map(p => [p.type, p.value])
  );
  const day = `${parts.year}-${parts.month}-${parts.day}`;
  if (unit === 'day') return day;
  const hour = `${day}T${pad(Number(parts.hour))}`;
  return unit === 'hour' ? hour : `${hour}:${parts.minute}`;
};

/** Claims [job] for [period]. False when another instance already holds an unexpired claim. */
export const acquireJobLock = async (job: string, period: string, ttlMs: number): Promise<boolean> => {
  const now = new Date();
  try {
    await JobLock.findOneAndUpdate(
      { _id: `${job}:${period}`, expiresAt: { $lte: now } },
      { $set: { job, period, owner: INSTANCE_ID, lockedAt: now, expiresAt: new Date(now.getTime() + ttlMs) } },
      { upsert: true }
    );
    return true;
  } catch (error: any) {
    // The claim exists and has not expired: the upsert collides on _id.
    if (error?.code === 11000) return false;
    throw error;
  }
};

const releaseJobLock = (job: string, period: string) =>
  JobLock.deleteOne({ _id: `${job}:${period}`, owner: INSTANCE_ID });

/**
 * Runs [fn] at most once per [period] across all server instances, logging start, success or
 * failure with the duration. A failed run releases its claim so a later trigger may retry.
 */
export const runExclusive = async (
  job: string,
  period: string,
  ttlMs: number,
  fn: () => Promise<unknown>
): Promise<void> => {
  let claimed: boolean;
  try {
    claimed = await acquireJobLock(job, period, ttlMs);
  } catch (error: any) {
    logger.error(`Job ${job}: could not claim lock`, { period, message: error?.message });
    return;
  }
  if (!claimed) {
    logger.info(`Job ${job}: already claimed for ${period}, skipping`);
    return;
  }

  const startedAt = Date.now();
  logger.info(`Job ${job}: started`, { period });
  try {
    await fn();
    logger.info(`Job ${job}: succeeded`, { period, durationMs: Date.now() - startedAt });
  } catch (error: any) {
    logger.error(`Job ${job}: failed`, { period, durationMs: Date.now() - startedAt, message: error?.message });
    await releaseJobLock(job, period).catch((releaseError: any) =>
      logger.error(`Job ${job}: could not release lock`, { period, message: releaseError?.message })
    );
  }
};

/** node-cron options for every scheduled job: APP_TIMEZONE, and no overlapping runs in-process. */
export const cronOptions = () => ({ timezone: appTimezone(), noOverlap: true });

type PeriodUnit = 'day' | 'hour' | 'minute';

// How long a claim lasts. It only has to outlive the instances' simultaneous firing of the same
// scheduled slot; the next slot has a different period key.
const CLAIM_TTL_MS: Record<PeriodUnit, number> = {
  day: 20 * 60 * 60 * 1000,
  hour: 50 * 60 * 1000,
  minute: 10 * 60 * 1000
};

/**
 * A node-cron callback that runs [fn] once per scheduled slot across all instances. The slot is
 * the time node-cron scheduled the run for, labelled per [unit] in APP_TIMEZONE.
 */
export const exclusive = (job: string, unit: PeriodUnit, fn: () => Promise<unknown>) =>
  (context?: { date?: Date }) => runExclusive(job, jobPeriod(unit, context?.date ?? new Date()), CLAIM_TTL_MS[unit], fn);
