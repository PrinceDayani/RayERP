import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import cron from 'node-cron';
import { AnyBulkWriteOperation } from 'mongoose';
import Attendance, { IAttendance } from './Attendance';
import AttendancePhotoHash, { IAttendancePhotoHash } from './AttendancePhotoHash';
import { MarkedPhoto, markOf, sha256 } from './photoMark';
import { cronOptions, exclusive } from '../../../utils/jobLock';
import { logger } from '../../../utils/logger';
import { addZonedDays, startOfZonedDay } from '../../../utils/timezoneHelper';

// Attendance photos are personal data: they live under the private uploads root (the persistent
// volume in production), never under the statically served public/uploads, and are read back
// only through the attendance photo endpoints.
export const UPLOAD_ROOT = path.join(process.cwd(), 'uploads');
const PHOTO_DIR = 'attendance';
export const STORED_PHOTO = /^attendance\/[a-f\d]{24}-(in|out|x)-[a-f\d]{16}\.(jpg|png|webp)$/;

/** Attendance photos are kept for today and the six days before it, for every account. */
export const PHOTO_RETENTION_DAYS = 7;
const CLEANUP_BATCH = 200;

/** First attendance day whose photos are still kept. */
export const photosKeptFrom = (): Date => addZonedDays(startOfZonedDay(), 1 - PHOTO_RETENTION_DAYS);

export const HAS_PHOTOS = {
  $or: [{ checkInPhoto: { $exists: true } }, { checkOutPhoto: { $exists: true } }, { 'sitePhotos.0': { $exists: true } }]
};

const removeFile = async (stored: string) => {
  try {
    await fs.unlink(path.join(UPLOAD_ROOT, stored));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
};

/** Writes a marked photo and records its hash. [discard] undoes both. */
export const storePhoto = async (
  { hash, image }: MarkedPhoto,
  slot: 'in' | 'out' | 'x',
  owner: Pick<IAttendancePhotoHash, 'attendance' | 'employee' | 'kind' | 'photoId'>
): Promise<{ stored: string; bytes: number; discard: () => Promise<void> }> => {
  const stored = `${PHOTO_DIR}/${owner.attendance}-${slot}-${crypto.randomBytes(8).toString('hex')}.jpg`;
  await fs.mkdir(path.join(UPLOAD_ROOT, PHOTO_DIR), { recursive: true });
  await fs.writeFile(path.join(UPLOAD_ROOT, stored), image, { flag: 'wx' });
  try {
    const record = await AttendancePhotoHash.create({ ...owner, hash, mark: markOf(hash), fileHash: sha256(image) });
    return {
      stored,
      bytes: image.length,
      discard: async () => {
        await Promise.all([removeFile(stored), record.deleteOne()]);
      }
    };
  } catch (error) {
    await removeFile(stored);
    throw error;
  }
};

/** Deletes the photos of attendance days that are past the retention period; the records stay. */
export const deleteExpiredPhotos = async (): Promise<{ days: number; photos: number }> => {
  const keptFrom = photosKeptFrom();
  let days = 0;
  let photos = 0;
  let after: unknown = null;

  for (;;) {
    const records = await Attendance.find({ date: { $lt: keptFrom }, ...HAS_PHOTOS, ...(after ? { _id: { $gt: after } } : {}) })
      .select('checkInPhoto checkOutPhoto sitePhotos')
      .sort({ _id: 1 })
      .limit(CLEANUP_BATCH)
      .lean();
    if (records.length === 0) break;
    after = records[records.length - 1]._id;

    const updates: AnyBulkWriteOperation<IAttendance>[] = [];
    for (const record of records) {
      const site = record.sitePhotos || [];
      const files = [record.checkInPhoto, record.checkOutPhoto, ...site.map(p => p.path)]
        .filter((stored): stored is string => !!stored && STORED_PHOTO.test(stored));
      try {
        // Files first: if one cannot be deleted, the record still names it and the next run retries.
        for (const stored of files) await removeFile(stored);
      } catch (error) {
        logger.warn('Expired attendance photo could not be deleted', {
          attendanceId: String(record._id),
          code: (error as NodeJS.ErrnoException).code
        });
        continue;
      }
      updates.push({
        updateOne: {
          filter: { _id: record._id },
          timestamps: false,
          update: {
            $unset: { checkInPhoto: 1, checkOutPhoto: 1 },
            $pull: { sitePhotos: { photoId: { $in: site.map(p => p.photoId) } } }
          }
        }
      });
      days++;
      photos += files.length;
    }
    if (updates.length > 0) await Attendance.bulkWrite(updates);
  }

  photos += await deleteStrayFiles(keptFrom);
  logger.info('Attendance photo cleanup completed', { days, photos, retentionDays: PHOTO_RETENTION_DAYS });
  return { days, photos };
};

/** Photos whose attendance record was deleted: nothing names them, so their own age decides. */
const deleteStrayFiles = async (keptFrom: Date): Promise<number> => {
  let names: string[];
  try {
    names = await fs.readdir(path.join(UPLOAD_ROOT, PHOTO_DIR));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return 0;
    throw error;
  }
  let deleted = 0;
  for (const name of names) {
    const stored = `${PHOTO_DIR}/${name}`;
    if (!STORED_PHOTO.test(stored)) continue;
    try {
      if ((await fs.stat(path.join(UPLOAD_ROOT, stored))).mtime >= keptFrom) continue;
      await removeFile(stored);
      deleted++;
    } catch (error) {
      logger.warn('Expired attendance photo could not be deleted', { file: name, code: (error as NodeJS.ErrnoException).code });
    }
  }
  return deleted;
};

export const startAttendancePhotoCleanup = () => {
  cron.schedule('20 0 * * *', exclusive('attendance-photo-cleanup', 'day', deleteExpiredPhotos), cronOptions());
};
