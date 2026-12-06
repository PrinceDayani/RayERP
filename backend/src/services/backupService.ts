import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { Readable, Transform } from 'stream';
import { pipeline } from 'stream/promises';
import { StringDecoder } from 'string_decoder';
import mongoose from 'mongoose';
import cron from 'node-cron';
import BackupLog, { BackupRunType } from '../models/BackupLog';
import BackupSchedule from '../models/BackupSchedule';
import AdminSettings from '../models/AdminSettings';
import { logger } from '../utils/logger';
import { appTimezone, zonedTimeToUtc } from '../utils/timezoneHelper';
import { cronOptions, jobPeriod, runExclusive } from '../utils/jobLock';

// Backup file format (one gzip file, one JSON value per line):
//   line 1   {"type":"manifest","format":"rayerp-backup","version":1,"database":..,"createdAt":..,"collections":[{name,count}]}
//   then     {"c":"<collection>","d":<document as canonical Extended JSON>}, each collection contiguous
//   last     {"type":"end","counts":{"<collection>":<documents written>}}
// Manifest counts are estimates taken before the dump; the end marker holds the exact counts.

const { EJSON } = mongoose.mongo.BSON;

const FORMAT = 'rayerp-backup';
const FORMAT_VERSION = 1;
const END_PREFIX = '{"type":"end"';
const DEFAULT_BACKUP_DIR = '/app/storage/backups';
const DEFAULT_RETENTION_DAYS = 14;
const LOCK_TTL_MS = 2 * 60 * 60 * 1000;
const INSERT_BATCH_SIZE = 1000;
const MAX_LINE_LENGTH = 64 * 1024 * 1024;

export const BACKUP_FILE_RE = /^rayerp-backup-(\d{8}T\d{6}Z)-[0-9a-f]{6}\.jsonl\.gz$/;
const PARTIAL_FILE_RE = /^rayerp-backup-(\d{8}T\d{6}Z)-[0-9a-f]{6}\.jsonl\.gz\.partial$/;
const COLLECTION_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]{0,119}$/;
const ROOT_ROLE_NAME_RE = /^\s*root\s*$/i;

// Operational collections a restore never writes: the run lock, the backup history and sign-in state
export const NON_RESTORABLE_COLLECTIONS = new Set(['joblocks', 'backuplogs', 'user_sessions', 'loginotps']);

type Frequency = 'daily' | 'weekly' | 'monthly';

export interface ScheduleTiming {
  frequency: Frequency;
  time: string; // HH:MM in APP_TIMEZONE
  dayOfWeek?: number;
  dayOfMonth?: number;
}

// Used when no BackupSchedule is active
const DEFAULT_SCHEDULE: ScheduleTiming = { frequency: 'daily', time: '01:30' };

export interface BackupActor {
  id?: unknown;
  name?: string;
  email?: string;
}

export interface BackupResult {
  backupId: string;
  fileName: string;
  size: number;
  checksum: string;
  durationMs: number;
  database: string;
  createdAt: Date;
  completedAt: Date;
  collections: { name: string; count: number }[];
}

export interface BackupFileInfo {
  fileName: string;
  size: number;
  createdAt: Date;
}

export interface RestoreRequest {
  filePath: string;
  confirm: string;
  collections?: string[];
  actor: BackupActor;
}

export interface RestoreResult {
  restoreId: string;
  sourceDatabase: string;
  sourceCreatedAt: string;
  preRestoreBackup: string;
  restored: Record<string, number>;
  rootRoleDocumentsSkipped: number;
  durationMs: number;
}

interface BackupManifest {
  type: 'manifest';
  format: string;
  version: number;
  database: string;
  createdAt: string;
  collections: { name: string; count: number }[];
}

export interface BackupInspection {
  manifest: BackupManifest;
  counts: Record<string, number>;
  rootRoleIds: string[];
}

/** An error the HTTP layer reports with its status code and message. */
export class BackupRequestError extends Error {
  constructor(message: string, public readonly statusCode: number) {
    super(message);
    this.name = 'BackupRequestError';
  }
}

export const getBackupDir = (): string => path.resolve(process.env.BACKUP_DIR || DEFAULT_BACKUP_DIR);

export const getRetentionDays = (): number => {
  const days = Number.parseInt(process.env.BACKUP_RETENTION_DAYS || '', 10);
  return Number.isInteger(days) && days > 0 ? days : DEFAULT_RETENTION_DAYS;
};

const toStamp = (date: Date): string => date.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');

const fromStamp = (stamp: string): number =>
  Date.UTC(
    Number(stamp.slice(0, 4)), Number(stamp.slice(4, 6)) - 1, Number(stamp.slice(6, 8)),
    Number(stamp.slice(9, 11)), Number(stamp.slice(11, 13)), Number(stamp.slice(13, 15))
  );

const isValidCollectionName = (name: string): boolean =>
  COLLECTION_NAME_RE.test(name) && !name.startsWith('system.');

// ---------------------------------------------------------------------------
// Mutex: only one backup or restore runs at a time across instances. The document lives in
// `joblocks` with the utils/jobLock shape, so its TTL index removes a lock whose holder died;
// that util has no release, which a mutex needs, hence this small variant.

interface RunLockDoc {
  _id: string;
  job: string;
  period: string;
  owner: string;
  lockedAt: Date;
  expiresAt: Date;
}

const RUN_LOCK_ID = 'backup-run:active';
const runLocks = () => mongoose.connection.db.collection<RunLockDoc>('joblocks');

async function withBackupLock<T>(work: () => Promise<T>): Promise<T> {
  const owner = `${os.hostname()}:${process.pid}:${crypto.randomUUID()}`;
  const now = new Date();
  try {
    await runLocks().findOneAndUpdate(
      { _id: RUN_LOCK_ID, expiresAt: { $lte: now } },
      {
        $set: {
          job: 'backup-run',
          period: 'active',
          owner,
          lockedAt: now,
          expiresAt: new Date(now.getTime() + LOCK_TTL_MS)
        }
      },
      { upsert: true }
    );
  } catch (error: any) {
    // The lock document exists and has not expired: the upsert collides on _id
    if (error?.code === 11000) {
      throw new BackupRequestError('Another backup or restore is running. Try again when it finishes.', 409);
    }
    throw error;
  }
  try {
    return await work();
  } finally {
    await runLocks()
      .deleteOne({ _id: RUN_LOCK_ID, owner })
      .catch((error: any) => logger.error('Backup lock release failed; it expires on its own', { error: error.message }));
  }
}

// ---------------------------------------------------------------------------
// Dump

async function dumpDatabase(type: BackupRunType, actor?: BackupActor): Promise<BackupResult> {
  const database = mongoose.connection.db;
  const startTime = new Date();
  const backupId = crypto.randomUUID();
  const dir = getBackupDir();
  const fileName = `rayerp-backup-${toStamp(startTime)}-${crypto.randomBytes(3).toString('hex')}.jsonl.gz`;
  const finalPath = path.join(dir, fileName);
  const partialPath = `${finalPath}.partial`;

  const log = await BackupLog.create({
    backupId,
    type,
    backupType: 'database',
    status: 'in-progress',
    startTime,
    createdBy: actor,
    fileName
  });
  logger.info('Backup started', { backupId, type, fileName });

  try {
    await fsp.mkdir(dir, { recursive: true });

    const infos = await database.listCollections({}, { nameOnly: false }).toArray();
    const names = infos
      .filter(info => info.type === 'collection' && !info.name.startsWith('system.'))
      .map(info => info.name)
      .sort();
    const skipped = infos.map(info => info.name).filter(name => !names.includes(name));
    if (skipped.length > 0) {
      logger.warn('Backup skips views and system collections', { backupId, skipped });
    }

    const manifestCollections: { name: string; count: number }[] = [];
    for (const name of names) {
      manifestCollections.push({ name, count: await database.collection(name).estimatedDocumentCount() });
    }

    const written: Record<string, number> = {};
    async function* lines(): AsyncGenerator<string> {
      const manifest: BackupManifest = {
        type: 'manifest',
        format: FORMAT,
        version: FORMAT_VERSION,
        database: database.databaseName,
        createdAt: startTime.toISOString(),
        collections: manifestCollections
      };
      yield `${JSON.stringify(manifest)}\n`;

      for (const name of names) {
        const prefix = `{"c":${JSON.stringify(name)},"d":`;
        let count = 0;
        let buffer = '';
        // promoteValues: false keeps Int32 / Double / Long distinct so they restore as the same BSON types
        const cursor = database.collection(name).find({}, { batchSize: 1000, promoteValues: false });
        for await (const doc of cursor) {
          buffer += `${prefix}${EJSON.stringify(doc, { relaxed: false })}}\n`;
          count++;
          if (buffer.length >= 1024 * 1024) {
            yield buffer;
            buffer = '';
          }
        }
        if (buffer) yield buffer;
        written[name] = count;
      }

      yield `${JSON.stringify({ type: 'end', counts: written })}\n`;
    }

    const hash = crypto.createHash('sha256');
    const hasher = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        hash.update(chunk);
        callback(null, chunk);
      }
    });

    await pipeline(
      Readable.from(lines()),
      zlib.createGzip(),
      hasher,
      fs.createWriteStream(partialPath, { flags: 'wx' })
    );
    await fsp.rename(partialPath, finalPath);

    const { size } = await fsp.stat(finalPath);
    const endTime = new Date();
    const durationMs = endTime.getTime() - startTime.getTime();
    const checksum = hash.digest('hex');
    const collections = names.map(name => ({ name, count: written[name] ?? 0 }));

    await BackupLog.updateOne(
      { _id: log._id },
      { $set: { status: 'success', endTime, duration: durationMs, size, checksum, collections } }
    );
    await AdminSettings.updateOne(
      {},
      { $set: { 'backup.lastBackupDate': endTime.toISOString() } },
      { upsert: true }
    );

    logger.info('Backup completed', { backupId, type, fileName, size, durationMs, collections: collections.length });
    return {
      backupId,
      fileName,
      size,
      checksum,
      durationMs,
      database: database.databaseName,
      createdAt: startTime,
      completedAt: endTime,
      collections
    };
  } catch (error: any) {
    await fsp.rm(partialPath, { force: true });
    await BackupLog.updateOne(
      { _id: log._id },
      { $set: { status: 'failed', endTime: new Date(), duration: Date.now() - startTime.getTime(), errorMessage: error.message } }
    );
    logger.error('Backup failed', { backupId, type, error: error.message });
    throw error;
  }
}

/** Deletes backup files (and abandoned partial files) older than BACKUP_RETENTION_DAYS. */
export async function applyRetention(): Promise<string[]> {
  const dir = getBackupDir();
  const retentionDays = getRetentionDays();
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const deleted: string[] = [];

  for (const name of await fsp.readdir(dir)) {
    const match = name.match(BACKUP_FILE_RE) ?? name.match(PARTIAL_FILE_RE);
    if (!match || fromStamp(match[1]) >= cutoff) continue;
    await fsp.unlink(path.join(dir, name));
    deleted.push(name);
  }

  if (deleted.length > 0) {
    logger.info('Old backups deleted', { retentionDays, deleted });
  }
  return deleted;
}

async function applyRetentionAfterBackup(): Promise<void> {
  try {
    await applyRetention();
  } catch (error: any) {
    // The new backup is good; a failed cleanup must not mark it failed
    logger.error('Backup retention cleanup failed', { error: error.message });
  }
}

/** Dumps the database now. Throws BackupRequestError(409) when another backup or restore holds the lock. */
export async function runManualBackup(actor: BackupActor): Promise<BackupResult> {
  return withBackupLock(async () => {
    const result = await dumpDatabase('manual', actor);
    await applyRetentionAfterBackup();
    return result;
  });
}

async function runScheduledBackup(): Promise<BackupResult | null> {
  try {
    return await withBackupLock(async () => {
      const result = await dumpDatabase('scheduled');
      await applyRetentionAfterBackup();
      return result;
    });
  } catch (error) {
    if (error instanceof BackupRequestError && error.statusCode === 409) {
      logger.info('Scheduled backup skipped: another backup or restore holds the lock');
      return null;
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Files

export async function listBackupFiles(): Promise<BackupFileInfo[]> {
  const dir = getBackupDir();
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch (error: any) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const files: BackupFileInfo[] = [];
  for (const fileName of names) {
    const match = fileName.match(BACKUP_FILE_RE);
    if (!match) continue;
    const { size } = await fsp.stat(path.join(dir, fileName));
    files.push({ fileName, size, createdAt: new Date(fromStamp(match[1])) });
  }
  return files.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
}

/** Absolute path of a backup file, or null when the name is not a backup file name. */
export function resolveBackupFile(fileName: string): string | null {
  if (typeof fileName !== 'string' || !BACKUP_FILE_RE.test(fileName)) return null;
  return path.join(getBackupDir(), fileName);
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) hash.update(chunk);
  return hash.digest('hex');
}

// ---------------------------------------------------------------------------
// Reading a backup file

const invalidBackup = (message: string) => new BackupRequestError(`Not a valid RayERP backup: ${message}`, 400);

async function* readLines(filePath: string): AsyncGenerator<string> {
  const source = fs.createReadStream(filePath);
  const gunzip = zlib.createGunzip();
  source.on('error', error => gunzip.destroy(error));
  source.pipe(gunzip);

  const decoder = new StringDecoder('utf8');
  let pending = '';
  try {
    for await (const chunk of gunzip) {
      const parts = decoder.write(chunk).split('\n');
      const last = parts.pop() as string;
      if (parts.length === 0) {
        pending += last;
      } else {
        const first = pending + parts[0];
        if (first) yield first;
        for (let i = 1; i < parts.length; i++) {
          if (parts[i]) yield parts[i];
        }
        pending = last;
      }
      if (pending.length > MAX_LINE_LENGTH) throw invalidBackup('a line is longer than 64 MB');
    }
    pending += decoder.end();
    if (pending) yield pending;
  } catch (error: any) {
    if (typeof error?.code === 'string' && error.code.startsWith('Z_')) {
      throw invalidBackup('the file is not gzip-compressed or is damaged');
    }
    throw error;
  } finally {
    source.destroy();
  }
}

function parseManifest(line: string): BackupManifest {
  let value: any;
  try {
    value = JSON.parse(line);
  } catch {
    throw invalidBackup('the first line is not a manifest');
  }
  if (value?.type !== 'manifest' || value.format !== FORMAT) throw invalidBackup('the first line is not a manifest');
  if (value.version !== FORMAT_VERSION) throw invalidBackup(`format version ${value.version} is not supported`);
  if (typeof value.database !== 'string' || !Array.isArray(value.collections)) {
    throw invalidBackup('the manifest is incomplete');
  }
  for (const collection of value.collections) {
    if (typeof collection?.name !== 'string' || !isValidCollectionName(collection.name)) {
      throw invalidBackup('the manifest lists an invalid collection name');
    }
  }
  return value as BackupManifest;
}

function parseEntry(line: string, lineNo: number): any {
  try {
    return EJSON.parse(line, { relaxed: false });
  } catch {
    throw invalidBackup(`line ${lineNo} is not valid Extended JSON`);
  }
}

/** Reads the whole file and checks it is a complete backup produced by this service. */
export async function inspectBackupFile(filePath: string): Promise<BackupInspection> {
  let manifest: BackupManifest | null = null;
  let listed = new Set<string>();
  let endCounts: Record<string, unknown> | null = null;
  const counts: Record<string, number> = {};
  const finished = new Set<string>();
  const rootRoleIds: string[] = [];
  let current: string | null = null;
  let lineNo = 0;

  for await (const line of readLines(filePath)) {
    lineNo++;
    if (lineNo === 1) {
      manifest = parseManifest(line);
      listed = new Set(manifest.collections.map(collection => collection.name));
      continue;
    }
    if (endCounts) throw invalidBackup('data follows the end marker');
    if (line.startsWith(END_PREFIX)) {
      try {
        endCounts = JSON.parse(line).counts ?? {};
      } catch {
        throw invalidBackup(`line ${lineNo} is not a valid end marker`);
      }
      continue;
    }

    const entry = parseEntry(line, lineNo);
    const name = entry?.c;
    const doc = entry?.d;
    if (typeof name !== 'string' || !listed.has(name) || !doc || typeof doc !== 'object' || doc._id === undefined) {
      throw invalidBackup(`line ${lineNo} is not a document of a listed collection`);
    }
    if (name !== current) {
      if (finished.has(name)) throw invalidBackup(`collection ${name} is split across the file`);
      if (current) finished.add(current);
      current = name;
    }
    counts[name] = (counts[name] ?? 0) + 1;
    if (name === 'roles' && typeof doc.name === 'string' && ROOT_ROLE_NAME_RE.test(doc.name)) {
      rootRoleIds.push(String(doc._id));
    }
  }

  if (!manifest) throw invalidBackup('the file is empty');
  if (!endCounts) throw invalidBackup('the end marker is missing, so the file is incomplete');
  for (const { name } of manifest.collections) {
    const expected = Number(endCounts[name] ?? 0);
    if (expected !== (counts[name] ?? 0)) {
      throw invalidBackup(`collection ${name} has ${counts[name] ?? 0} documents but the end marker says ${expected}`);
    }
  }
  return { manifest, counts, rootRoleIds };
}

// ---------------------------------------------------------------------------
// Restore

async function writeCollections(
  filePath: string,
  selected: string[],
  inspection: BackupInspection,
  progress: { restored: Record<string, number>; rootRoleDocumentsSkipped: number }
): Promise<void> {
  const database = mongoose.connection.db;
  const selectedSet = new Set(selected);
  const backupRootIds = new Set(inspection.rootRoleIds);
  const liveRoot = await database.collection('roles').findOne({ name: ROOT_ROLE_NAME_RE }, { projection: { _id: 1 } });
  const liveRootId = liveRoot ? String(liveRoot._id) : null;

  let current: string | null = null;
  let batch: any[] = [];

  const flush = async () => {
    if (!current || batch.length === 0) return;
    await database.collection(current).insertMany(batch, { ordered: true });
    progress.restored[current] += batch.length;
    batch = [];
  };

  const clear = async (name: string) => {
    // The live Root role is never deleted or replaced
    await database.collection(name).deleteMany(name === 'roles' ? { name: { $not: ROOT_ROLE_NAME_RE } } : {});
    progress.restored[name] = 0;
  };

  let lineNo = 0;
  for await (const line of readLines(filePath)) {
    lineNo++;
    if (lineNo === 1 || line.startsWith(END_PREFIX)) continue;

    const { c: name, d: doc } = parseEntry(line, lineNo);
    if (!selectedSet.has(name)) continue;
    if (name !== current) {
      await flush();
      current = name;
      await clear(name);
    }

    if (name === 'roles') {
      const isRootRole = typeof doc.name === 'string' && ROOT_ROLE_NAME_RE.test(doc.name);
      if (isRootRole || String(doc._id) === liveRootId) {
        progress.rootRoleDocumentsSkipped++;
        continue;
      }
    }
    // Users that held the backup's Root role keep Root through the live Root role
    if (name === 'users' && liveRoot && doc.role != null && backupRootIds.has(String(doc.role))) {
      doc.role = liveRoot._id;
    }

    batch.push(doc);
    if (batch.length >= INSERT_BATCH_SIZE) await flush();
  }
  await flush();

  // Selected collections that are empty in the backup end up empty
  for (const name of selected) {
    if (!(name in progress.restored)) await clear(name);
  }
}

/**
 * Replaces the selected collections (default: every restorable collection in the file) with the
 * file's documents, after taking a fresh backup. `confirm` must equal the live database name.
 */
export async function restoreFromBackupFile(request: RestoreRequest): Promise<RestoreResult> {
  const database = mongoose.connection.db;
  if (request.confirm !== database.databaseName) {
    throw new BackupRequestError(`To restore, set confirm to the database name "${database.databaseName}"`, 400);
  }

  const inspection = await inspectBackupFile(request.filePath);
  const available = inspection.manifest.collections.map(collection => collection.name);

  let selected: string[];
  if (request.collections && request.collections.length > 0) {
    const unknown = request.collections.filter(name => !available.includes(name));
    if (unknown.length > 0) throw new BackupRequestError(`Not in this backup: ${unknown.join(', ')}`, 400);
    const blocked = request.collections.filter(name => NON_RESTORABLE_COLLECTIONS.has(name));
    if (blocked.length > 0) throw new BackupRequestError(`These collections are never restored: ${blocked.join(', ')}`, 400);
    selected = Array.from(new Set(request.collections));
  } else {
    selected = available.filter(name => !NON_RESTORABLE_COLLECTIONS.has(name));
  }
  if (selected.length === 0) throw new BackupRequestError('The backup has no collections to restore', 400);

  return withBackupLock(async () => {
    const preRestore = await dumpDatabase('pre-restore', request.actor);

    const restoreId = crypto.randomUUID();
    const startTime = new Date();
    const log = await BackupLog.create({
      backupId: restoreId,
      type: 'restore',
      backupType: 'database',
      status: 'in-progress',
      startTime,
      createdBy: request.actor,
      modules: selected,
      metadata: {
        sourceDatabase: inspection.manifest.database,
        sourceCreatedAt: inspection.manifest.createdAt,
        preRestoreBackup: preRestore.fileName
      }
    });
    logger.warn('Restore started', {
      restoreId,
      collections: selected.length,
      sourceCreatedAt: inspection.manifest.createdAt,
      preRestoreBackup: preRestore.fileName
    });

    const progress = { restored: {} as Record<string, number>, rootRoleDocumentsSkipped: 0 };
    const restoredList = () => Object.entries(progress.restored).map(([name, count]) => ({ name, count }));
    try {
      await writeCollections(request.filePath, selected, inspection, progress);

      const durationMs = Date.now() - startTime.getTime();
      await BackupLog.updateOne(
        { _id: log._id },
        { $set: { status: 'success', endTime: new Date(), duration: durationMs, collections: restoredList() } }
      );
      logger.warn('Restore completed', { restoreId, durationMs, collections: selected.length });

      return {
        restoreId,
        sourceDatabase: inspection.manifest.database,
        sourceCreatedAt: inspection.manifest.createdAt,
        preRestoreBackup: preRestore.fileName,
        restored: progress.restored,
        rootRoleDocumentsSkipped: progress.rootRoleDocumentsSkipped,
        durationMs
      };
    } catch (error: any) {
      await BackupLog.updateOne(
        { _id: log._id },
        {
          $set: {
            status: 'failed',
            endTime: new Date(),
            duration: Date.now() - startTime.getTime(),
            errorMessage: error.message,
            collections: restoredList()
          }
        }
      );
      logger.error('Restore failed', { restoreId, error: error.message, preRestoreBackup: preRestore.fileName });
      throw error;
    }
  });
}

// ---------------------------------------------------------------------------
// Scheduler

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const formatters = new Map<string, Intl.DateTimeFormat>();

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number;
}

function localParts(date: Date, timeZone: string): LocalParts {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      weekday: 'short'
    });
    formatters.set(timeZone, formatter);
  }
  const values: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) values[part.type] = part.value;
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    weekday: WEEKDAYS.indexOf(values.weekday)
  };
}

const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();

const parseTime = (time: string): [number, number] => {
  const [hour, minute] = String(time).split(':').map(Number);
  return [hour, minute];
};

function dayMatches(timing: ScheduleTiming, year: number, month: number, day: number, weekday: number): boolean {
  if (timing.frequency === 'weekly') return weekday === (timing.dayOfWeek ?? 0);
  // Day 29-31 runs on the last day of shorter months
  if (timing.frequency === 'monthly') return day === Math.min(timing.dayOfMonth ?? 1, daysInMonth(year, month));
  return true;
}

function isDue(timing: ScheduleTiming, now: LocalParts): boolean {
  const [hour, minute] = parseTime(timing.time);
  return now.hour === hour && now.minute === minute && dayMatches(timing, now.year, now.month, now.day, now.weekday);
}

/** First run of the schedule strictly after `from`, interpreted in APP_TIMEZONE. */
export function computeNextRun(timing: ScheduleTiming, from: Date = new Date()): Date {
  const timeZone = appTimezone();
  const [hour, minute] = parseTime(timing.time);
  const start = localParts(from, timeZone);
  for (let offset = 0; offset <= 62; offset++) {
    const day = new Date(Date.UTC(start.year, start.month - 1, start.day + offset));
    const year = day.getUTCFullYear();
    const month = day.getUTCMonth() + 1;
    if (!dayMatches(timing, year, month, day.getUTCDate(), day.getUTCDay())) continue;
    const candidate = zonedTimeToUtc(year, month, day.getUTCDate(), hour, minute, timeZone);
    if (candidate.getTime() > from.getTime()) return candidate;
  }
  throw new Error(`Backup schedule time "${timing.time}" is not a valid HH:MM time`);
}

let schedulerStarted = false;

async function runSchedulerTick(now: Date): Promise<void> {
  try {
    const local = localParts(now, appTimezone());
    const active = await BackupSchedule.find({ isActive: true }).select('frequency time dayOfWeek dayOfMonth').lean();
    const timings: ScheduleTiming[] = active.length > 0 ? active : [DEFAULT_SCHEDULE];
    if (!timings.some(timing => isDue(timing, local))) return;

    const settings = await AdminSettings.findOne().select('backup.autoBackup').lean();
    if (settings?.backup?.autoBackup === false) {
      logger.warn('Scheduled backup skipped: automated backups are turned off in admin settings');
      return;
    }

    // One instance claims this minute; runExclusive logs start, success or failure with the duration
    await runExclusive('backup-scheduled', jobPeriod('minute', now), LOCK_TTL_MS, async () => {
      const result = await runScheduledBackup();
      if (!result) return;
      for (const schedule of active.filter(timing => isDue(timing, local))) {
        await BackupSchedule.updateOne(
          { _id: schedule._id },
          { $set: { lastRun: now, nextRun: computeNextRun(schedule, now) } }
        );
      }
    });
  } catch (error: any) {
    logger.error('Scheduled backup check failed', { error: error.message });
  }
}

/**
 * Checks every minute whether an active BackupSchedule (frequency, time, day in APP_TIMEZONE) is
 * due; with no active schedule it backs up nightly at 01:30. Call once after MongoDB connects.
 */
export function startBackupScheduler(): void {
  if (schedulerStarted) return;
  cron.schedule('* * * * *', () => runSchedulerTick(new Date()), { ...cronOptions(), name: 'backup-scheduler' });
  schedulerStarted = true;
  logger.info('Backup scheduler started', {
    timeZone: appTimezone(),
    backupDir: getBackupDir(),
    retentionDays: getRetentionDays(),
    defaultSchedule: `${DEFAULT_SCHEDULE.frequency} at ${DEFAULT_SCHEDULE.time}`
  });
}
