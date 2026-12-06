import express, { NextFunction, Request, Response } from 'express';
import os from 'os';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import {
  createSystemBackup,
  listBackups,
  downloadBackupFile,
  downloadBackupById,
  getBackupLogs,
  verifyBackup,
  createBackupSchedule,
  getBackupSchedules,
  updateBackupSchedule,
  deleteBackupSchedule,
  restoreFromBackup
} from '../controllers/backupController';
import { authenticateToken } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/permission.middleware';
import { isRoot } from '../utils/effectivePermissions';

const router = express.Router();

// A backup dumps the whole database: a few runs an hour is plenty
const backupRunLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many backup requests. Try again later.' }
});

const restoreUpload = multer({
  dest: os.tmpdir(),
  limits: { fileSize: 512 * 1024 * 1024, files: 1, fields: 10 },
  fileFilter: (_req, file, callback) => callback(null, file.originalname.toLowerCase().endsWith('.jsonl.gz'))
});

// A backup holds the whole database, password hashes included: only Root may read or restore one
const requireRoot = (req: Request, res: Response, next: NextFunction) => {
  if (!isRoot(req.user)) {
    return res.status(403).json({ success: false, message: 'Only Root can download or restore a backup' });
  }
  next();
};

const receiveBackupFile = (req: Request, res: Response, next: NextFunction) => {
  restoreUpload.single('backupFile')(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      return res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ success: false, message: error.message });
    }
    if (error) return next(error);
    next();
  });
};

// Run a database backup now and download it
router.get('/download', authenticateToken, requireRoot, backupRunLimiter, createSystemBackup);
// Download a stored backup by its backup log id
router.get('/download/:backupId', authenticateToken, requireRoot, downloadBackupById);

// Backup files on the backup volume
router.get('/files', authenticateToken, requirePermission('backups.view'), listBackups);
// Download a stored backup by file name
router.get('/files/:fileName', authenticateToken, requireRoot, downloadBackupFile);

// Backup logs
router.get('/logs', authenticateToken, requirePermission('backups.view'), getBackupLogs);
router.get('/verify/:backupId', authenticateToken, requirePermission('backups.view'), verifyBackup);

// Backup schedules
router.post('/schedules', authenticateToken, requirePermission('backups.manage'), createBackupSchedule);
router.get('/schedules', authenticateToken, requirePermission('backups.view'), getBackupSchedules);
router.put('/schedules/:id', authenticateToken, requirePermission('backups.manage'), updateBackupSchedule);
router.delete('/schedules/:id', authenticateToken, requirePermission('backups.manage'), deleteBackupSchedule);

// Restore from an uploaded .jsonl.gz or a stored backup (Root only; fields: backupFile or backupId/fileName, confirm, collections)
router.post('/restore', authenticateToken, requireRoot, backupRunLimiter, receiveBackupFile, restoreFromBackup);

export default router;
