import cron from 'node-cron';
import fs from 'fs';
import path from 'path';
import Employee from '../modules/hr/employees/Employee';
import Leave from '../modules/hr/leave/Leave';
import Achievement from '../modules/hr/achievements/Achievement';
import Task from '../models/Task';
import ProjectFile from '../models/ProjectFile';
import DailyReport from '../models/DailyReport';
import { HR_DOCUMENTS_SUBDIR, PUBLIC_UPLOADS_DIR, UPLOADS_DIR } from '../middleware/upload.middleware';
import { logger } from '../utils/logger';
import { cronOptions, exclusive } from '../utils/jobLock';

// A file younger than this may belong to an upload whose record is still being written.
const GRACE_MS = 24 * 60 * 60 * 1000;
// If more than this share of the scanned files looks unreferenced, something is wrong with the
// reference lookup (wrong database, schema change), so nothing is deleted.
const MAX_ORPHAN_SHARE = 0.5;
const ORPHAN_ALERT_MIN = 50;

/**
 * Only directories whose writers are all known are swept, and in each only files whose names
 * match what those writers generate. Anything else (attendance photos, chat, reports, finance
 * documents, backups, hand-placed files) is never touched.
 */
const SWEPT_DIRS: { dir: string; generatedName: RegExp }[] = [
  // Profile photos (uploadAvatarImage)
  { dir: path.join(PUBLIC_UPLOADS_DIR, 'avatars'), generatedName: /^avatar-\d+-[0-9a-f]+\.(jpg|png|webp)$/ },
  // Older profile photos written to the public root
  { dir: PUBLIC_UPLOADS_DIR, generatedName: /^avatar-\d+-\d+\.[a-z0-9]+$/i },
  // Task attachments, and older employee documents and profile photos (upload.middleware)
  { dir: UPLOADS_DIR, generatedName: /^\d+-[0-9a-f]+(\.[a-z0-9]+)?$/i },
  // Employee documents (uploadHrDocument)
  {
    dir: path.join(UPLOADS_DIR, HR_DOCUMENTS_SUBDIR),
    generatedName: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\.[a-z0-9]+)?$/i
  },
  // Project files, older ("file-<time>-<n>") and current names
  { dir: path.join(UPLOADS_DIR, 'projects'), generatedName: /^(file-\d+-\d+|\d+-[0-9a-f]+)(\.[a-z0-9]+)?$/i }
];

/** File names referenced by any record that can point at a swept file. */
const referencedFileNames = async (): Promise<Set<string>> => {
  const lists = await Promise.all([
    Employee.distinct('avatarUrl'),
    Employee.distinct('documents.url'),
    Task.distinct('attachments.url'),
    Task.distinct('attachments.filename'),
    ProjectFile.distinct('path'),
    ProjectFile.distinct('name'),
    Leave.distinct('documents'),
    Achievement.distinct('attachments'),
    DailyReport.distinct('attachments')
  ]);
  const names = new Set<string>();
  for (const value of lists.flat()) {
    if (typeof value === 'string' && value) names.add(path.posix.basename(value.split(path.win32.sep).join('/')));
  }
  return names;
};

/** Deletes swept files that no record references and that are past the grace period. */
export const cleanupOrphanedFiles = async (): Promise<{ scanned: number; deleted: number }> => {
  const referenced = await referencedFileNames();
  const cutoff = Date.now() - GRACE_MS;

  let scanned = 0;
  const orphans: string[] = [];
  for (const { dir, generatedName } of SWEPT_DIRS) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !generatedName.test(entry.name)) continue;
      scanned++;
      if (referenced.has(entry.name)) continue;
      const filePath = path.join(dir, entry.name);
      if (fs.statSync(filePath).mtimeMs > cutoff) continue;
      orphans.push(filePath);
    }
  }

  if (orphans.length > ORPHAN_ALERT_MIN && orphans.length > scanned * MAX_ORPHAN_SHARE) {
    throw new Error(
      `Refusing to delete ${orphans.length} of ${scanned} upload files as unreferenced; check the database the server is connected to`
    );
  }

  let deleted = 0;
  for (const filePath of orphans) {
    try {
      fs.unlinkSync(filePath);
      deleted++;
    } catch (err: any) {
      logger.warn('Failed to delete orphaned upload', { file: path.basename(filePath), message: err?.message });
    }
  }

  logger.info('File cleanup completed', { scanned, deleted });
  return { scanned, deleted };
};

/**
 * File Cleanup Job - removes uploaded files no record references.
 * Runs daily at 2 AM (APP_TIMEZONE), once across all server instances.
 */
export const startFileCleanup = () => {
  cron.schedule('0 2 * * *', exclusive('file-cleanup', 'day', cleanupOrphanedFiles), cronOptions());

  logger.info('✅ File cleanup cron job started (daily at 2 AM)');
};
