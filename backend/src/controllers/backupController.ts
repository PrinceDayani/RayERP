import { Request, Response } from 'express';
import fsp from 'fs/promises';
import mongoose from 'mongoose';
import BackupLog from '../models/BackupLog';
import BackupSchedule from '../models/BackupSchedule';
import {
  BackupActor,
  BackupRequestError,
  computeNextRun,
  getRetentionDays,
  inspectBackupFile,
  listBackupFiles,
  resolveBackupFile,
  restoreFromBackupFile,
  runManualBackup,
  sha256File
} from '../services/backupService';
import { logger } from '../utils/logger';

const actorOf = (req: Request): BackupActor => ({
  id: req.user?._id,
  name: req.user?.name,
  email: req.user?.email
});

const sendError = (res: Response, error: any, message: string) => {
  if (error instanceof BackupRequestError) {
    return res.status(error.statusCode).json({ success: false, message: error.message });
  }
  logger.error(message, { error: error?.message });
  return res.status(500).json({ success: false, message: `${message}: ${error?.message}` });
};

const sendBackupFile = async (res: Response, fileName: string) => {
  const filePath = resolveBackupFile(fileName);
  if (!filePath) {
    return res.status(400).json({ success: false, message: 'Invalid backup file name' });
  }
  try {
    await fsp.stat(filePath);
  } catch (error: any) {
    if (error.code === 'ENOENT') {
      return res.status(404).json({ success: false, message: 'Backup file not found' });
    }
    throw error;
  }
  res.download(filePath, fileName, error => {
    if (!error) return;
    logger.error('Backup download failed', { fileName, error: error.message });
    if (!res.headersSent) res.status(500).json({ success: false, message: 'Backup download failed' });
  });
};

// Runs a database backup now and sends the file
export const createSystemBackup = async (req: Request, res: Response) => {
  if (req.query.encrypt === 'true') {
    return res.status(400).json({ success: false, message: 'Encrypted backups are not available' });
  }
  try {
    const backup = await runManualBackup(actorOf(req));
    await sendBackupFile(res, backup.fileName);
  } catch (error) {
    sendError(res, error, 'Backup failed');
  }
};

// Backup files on the backup volume, newest first
export const listBackups = async (_req: Request, res: Response) => {
  try {
    const files = await listBackupFiles();
    const logs = await BackupLog.find({ fileName: { $in: files.map(file => file.fileName) }, status: 'success' })
      .select('backupId fileName type checksum')
      .lean();
    const logByFile = new Map(logs.map(log => [log.fileName, log]));

    res.json({
      success: true,
      data: {
        retentionDays: getRetentionDays(),
        backups: files.map(file => ({
          ...file,
          backupId: logByFile.get(file.fileName)?.backupId ?? null,
          type: logByFile.get(file.fileName)?.type ?? null,
          checksum: logByFile.get(file.fileName)?.checksum ?? null
        }))
      }
    });
  } catch (error) {
    sendError(res, error, 'Failed to list backups');
  }
};

export const downloadBackupFile = async (req: Request, res: Response) => {
  try {
    await sendBackupFile(res, req.params.fileName);
  } catch (error) {
    sendError(res, error, 'Backup download failed');
  }
};

export const downloadBackupById = async (req: Request, res: Response) => {
  try {
    const backupLog = await BackupLog.findOne({ backupId: req.params.backupId, status: 'success' })
      .select('fileName')
      .lean();
    if (!backupLog?.fileName) {
      return res.status(404).json({ success: false, message: 'No backup file is recorded for this backup' });
    }
    await sendBackupFile(res, backupLog.fileName);
  } catch (error) {
    sendError(res, error, 'Backup download failed');
  }
};

// Get backup logs with pagination
export const getBackupLogs = async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 10;
    const skip = (page - 1) * limit;

    const logs = await BackupLog.find()
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const total = await BackupLog.countDocuments();

    res.json({
      success: true,
      logs,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch backup logs', error: error.message });
  }
};

// Re-reads the backup file: it must exist, match the recorded checksum and parse as a complete backup
export const verifyBackup = async (req: Request, res: Response) => {
  try {
    const backupLog = await BackupLog.findOne({ backupId: req.params.backupId });
    if (!backupLog) {
      return res.status(404).json({ success: false, message: 'Backup not found' });
    }

    let isHealthy = false;
    let problem = '';
    const filePath = backupLog.status === 'success' && backupLog.fileName ? resolveBackupFile(backupLog.fileName) : null;
    if (!filePath) {
      problem = 'no backup file is recorded for this run';
    } else {
      try {
        const checksum = await sha256File(filePath);
        if (backupLog.checksum && checksum !== backupLog.checksum) {
          problem = 'the file no longer matches its recorded checksum';
        } else {
          await inspectBackupFile(filePath);
          isHealthy = true;
        }
      } catch (error: any) {
        if (error.code === 'ENOENT') problem = 'the backup file no longer exists';
        else if (error instanceof BackupRequestError) problem = error.message;
        else throw error;
      }
    }

    await BackupLog.updateOne(
      { _id: backupLog._id },
      { $set: { isHealthy, 'metadata.lastVerified': new Date() } }
    );

    res.json({
      success: true,
      message: isHealthy ? 'Backup is healthy' : `Backup verification failed: ${problem}`,
      isHealthy
    });
  } catch (error) {
    sendError(res, error, 'Failed to verify backup');
  }
};

// Backup schedules. Only frequency, time, dayOfWeek, dayOfMonth and isActive change when backups run.
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

const SCHEDULE_RULES: Record<string, (value: any) => string | undefined> = {
  name: v => (typeof v === 'string' && v.trim().length >= 1 && v.trim().length <= 100 ? undefined : 'name must be 1-100 characters'),
  description: v => (typeof v === 'string' && v.length <= 500 ? undefined : 'description must be at most 500 characters'),
  frequency: v => (['daily', 'weekly', 'monthly'].includes(v) ? undefined : 'frequency must be daily, weekly or monthly'),
  time: v => (typeof v === 'string' && TIME_RE.test(v) ? undefined : 'time must be HH:MM in 24-hour format'),
  dayOfWeek: v => (Number.isInteger(v) && v >= 0 && v <= 6 ? undefined : 'dayOfWeek must be 0 (Sunday) to 6'),
  dayOfMonth: v => (Number.isInteger(v) && v >= 1 && v <= 31 ? undefined : 'dayOfMonth must be 1 to 31'),
  backupType: v => (['database', 'full'].includes(v) ? undefined : 'backupType must be database or full; file and incremental backups are not available'),
  modules: v => (Array.isArray(v) && v.length <= 20 && v.every(m => typeof m === 'string' && m.length <= 50) ? undefined : 'modules must be a list of module names'),
  isEncrypted: v => (v === false ? undefined : 'Encrypted backups are not available'),
  storageLocation: v => (v === 'local' ? undefined : 'Only local storage (the server backup volume) is available'),
  isActive: v => (typeof v === 'boolean' ? undefined : 'isActive must be true or false'),
  retentionDays: v => (Number.isInteger(v) && v >= 1 && v <= 3650 ? undefined : 'retentionDays must be 1 to 3650')
};

const pickScheduleFields = (body: any, creating: boolean): { value?: Record<string, any>; error?: string } => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Request body must be a JSON object' };
  const value: Record<string, any> = {};
  for (const [field, rule] of Object.entries(SCHEDULE_RULES)) {
    if (body[field] === undefined) continue;
    const error = rule(body[field]);
    if (error) return { error };
    value[field] = typeof body[field] === 'string' ? body[field].trim() : body[field];
  }
  if (creating) {
    const missing = ['name', 'frequency', 'time'].filter(field => value[field] === undefined);
    if (missing.length > 0) return { error: `Required: ${missing.join(', ')}` };
    value.backupType = value.backupType ?? 'database';
  }
  return { value };
};

export const createBackupSchedule = async (req: Request, res: Response) => {
  try {
    const { value, error } = pickScheduleFields(req.body, true);
    if (error) return res.status(400).json({ success: false, message: error });

    const schedule = new BackupSchedule({
      ...value,
      nextRun: computeNextRun({
        frequency: value.frequency,
        time: value.time,
        dayOfWeek: value.dayOfWeek,
        dayOfMonth: value.dayOfMonth
      }),
      createdBy: {
        id: req.user._id,
        name: req.user.name,
        email: req.user.email
      }
    });

    await schedule.save();
    res.status(201).json({ success: true, schedule });
  } catch (error) {
    sendError(res, error, 'Failed to create backup schedule');
  }
};

// Get backup schedules
export const getBackupSchedules = async (req: Request, res: Response) => {
  try {
    const schedules = await BackupSchedule.find().sort({ createdAt: -1 });
    res.json({ success: true, schedules });
  } catch (error) {
    res.status(500).json({ message: 'Failed to fetch backup schedules', error: error.message });
  }
};

export const updateBackupSchedule = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid schedule id' });
    }
    const { value, error } = pickScheduleFields(req.body, false);
    if (error) return res.status(400).json({ success: false, message: error });

    const schedule = await BackupSchedule.findById(id);
    if (!schedule) {
      return res.status(404).json({ success: false, message: 'Schedule not found' });
    }

    schedule.set(value);
    schedule.nextRun = computeNextRun({
      frequency: schedule.frequency,
      time: schedule.time,
      dayOfWeek: schedule.dayOfWeek,
      dayOfMonth: schedule.dayOfMonth
    });
    await schedule.save();

    res.json({ success: true, schedule });
  } catch (error) {
    sendError(res, error, 'Failed to update backup schedule');
  }
};

export const deleteBackupSchedule = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid schedule id' });
    }
    const schedule = await BackupSchedule.findByIdAndDelete(id);

    if (!schedule) {
      return res.status(404).json({ message: 'Schedule not found' });
    }

    res.json({ success: true, message: 'Schedule deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Failed to delete backup schedule', error: error.message });
  }
};

// Comma-separated string or repeated multipart field
const parseCollectionList = (value: unknown): string[] | undefined => {
  if (value === undefined || value === '') return undefined;
  const items = Array.isArray(value) ? value : String(value).split(',');
  return items.map(item => String(item).trim()).filter(Boolean);
};

// Path of a stored backup named by backupId or fileName in the request body, or null
const storedBackupPath = async (body: any): Promise<string | null> => {
  if (typeof body?.backupId === 'string' && body.backupId) {
    const backupLog = await BackupLog.findOne({ backupId: body.backupId, status: 'success' }).select('fileName').lean();
    return backupLog?.fileName ? resolveBackupFile(backupLog.fileName) : null;
  }
  return typeof body?.fileName === 'string' ? resolveBackupFile(body.fileName) : null;
};

// Restores from an uploaded .jsonl.gz (multipart field backupFile) or a stored backup named by
// backupId or fileName. Root only (enforced by the route). Fields: confirm (the live database
// name, required), collections (optional, comma-separated).
export const restoreFromBackup = async (req: Request, res: Response) => {
  const upload = req.file;
  try {
    const filePath = upload?.path ?? (await storedBackupPath(req.body));
    if (!filePath) {
      return res.status(400).json({
        success: false,
        message: 'Upload a .jsonl.gz backup in the backupFile field, or name a stored backup by backupId or fileName'
      });
    }
    if (!upload) {
      try {
        await fsp.stat(filePath);
      } catch (error: any) {
        if (error.code === 'ENOENT') return res.status(404).json({ success: false, message: 'Backup file not found' });
        throw error;
      }
    }

    const result = await restoreFromBackupFile({
      filePath,
      confirm: typeof req.body?.confirm === 'string' ? req.body.confirm : '',
      collections: parseCollectionList(req.body?.collections),
      actor: actorOf(req)
    });
    res.json({
      success: true,
      message: `Restored ${Object.keys(result.restored).length} collections. The backup taken just before the restore is ${result.preRestoreBackup}.`,
      data: result
    });
  } catch (error) {
    sendError(res, error, 'Restore failed');
  } finally {
    // Only the uploaded temp file is removed; stored backups stay
    if (upload) await fsp.rm(upload.path, { force: true });
  }
};
