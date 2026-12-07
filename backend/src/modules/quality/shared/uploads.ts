import { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import mongoose, { Schema } from 'mongoose';
import { logger } from '../../../utils/logger';
import { badRequest, HttpError, notFound } from './http';

// Photos and reports for quality, safety and daily site report records. Files live under the private uploads root
// (the persistent volume in production), never under the statically served public/uploads, and are
// read back only through authenticated download endpoints that check access to the owning record.

export const UPLOAD_ROOT = path.join(process.cwd(), 'uploads');
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export type UploadArea = 'quality' | 'safety' | 'daily-reports';

export interface IStoredFile {
  _id: mongoose.Types.ObjectId;
  path: string;
  mimeType: string;
  size: number;
  originalName?: string;
  caption?: string;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
  /** Retry key from the field app, so a repeated upload is not stored twice. */
  clientRequestId?: string;
}

export const storedFileSchema = new Schema<IStoredFile>({
  path: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  originalName: { type: String, maxlength: 120 },
  caption: { type: String, trim: true, maxlength: 300 },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: Date.now },
  clientRequestId: { type: String, maxlength: 64 }
});

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

interface FileType {
  ext: 'jpg' | 'png' | 'webp' | 'pdf';
  mime: string;
  matches: (b: Buffer) => boolean;
}

// The file's own bytes decide its type; the client's file name and declared content type are not trusted.
const FILE_TYPES: FileType[] = [
  { ext: 'jpg', mime: 'image/jpeg', matches: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', mime: 'image/png', matches: b => b.length > 8 && b.subarray(0, 8).equals(PNG_SIGNATURE) },
  {
    ext: 'webp',
    mime: 'image/webp',
    matches: b => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
  },
  { ext: 'pdf', mime: 'application/pdf', matches: b => b.length > 5 && b.toString('ascii', 0, 5) === '%PDF-' }
];

const IMAGE_EXTS = ['jpg', 'png', 'webp'] as const;

const STORED_PATH = /^(quality|safety|daily-reports)\/[a-z-]+\/[a-f\d]{24}-[a-f\d]{16}\.(jpg|png|webp|pdf)$/;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 4 }
}).single('file');

/** Multipart parser for one file in form field 'file'; turns multer's limit errors into 4xx replies. */
export const receiveFile = (req: Request, res: Response, next: NextFunction) => {
  upload(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      return error.code === 'LIMIT_FILE_SIZE'
        ? res.status(413).json({ success: false, message: 'File must be 10 MB or smaller' })
        : res.status(400).json({ success: false, message: `Invalid upload: ${error.message}` });
    }
    next(error);
  });
};

// Keyed by account rather than IP: a whole site's phones can share one carrier IP.
export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: (req: Request) => String(req.user?._id ?? req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many uploads. Please try again later.' }
});

const safeName = (name: unknown): string | undefined => {
  if (typeof name !== 'string') return undefined;
  const cleaned = path.basename(name).replace(/[^A-Za-z0-9._ -]/g, '_').trim().slice(0, 120);
  return cleaned || undefined;
};

/**
 * Validates the uploaded file's bytes against [allowed] and writes it under
 * uploads/<area>/<folder>/ with a server-generated name. Returns the sub-document to store.
 */
export const storeUpload = async (
  req: Request,
  area: UploadArea,
  folder: string,
  ownerId: string,
  allowed: 'image' | 'image-or-pdf' = 'image-or-pdf'
): Promise<Omit<IStoredFile, '_id'> & { _id: mongoose.Types.ObjectId }> => {
  const file = req.file;
  if (!file) throw badRequest('A file is required in form field "file"');
  const type = FILE_TYPES.find(t => t.matches(file.buffer));
  const imageOnly = allowed === 'image';
  if (!type || (imageOnly && !IMAGE_EXTS.includes(type.ext as (typeof IMAGE_EXTS)[number]))) {
    throw new HttpError(415, imageOnly ? 'Photo must be a JPEG, PNG or WebP image' : 'File must be a JPEG, PNG or WebP image or a PDF');
  }
  const stored = `${area}/${folder}/${ownerId}-${crypto.randomBytes(8).toString('hex')}.${type.ext}`;
  await fs.mkdir(path.join(UPLOAD_ROOT, area, folder), { recursive: true });
  await fs.writeFile(path.join(UPLOAD_ROOT, stored), file.buffer, { flag: 'wx' });
  const caption = typeof req.body?.caption === 'string' ? req.body.caption.trim().slice(0, 300) : undefined;
  return {
    _id: new mongoose.Types.ObjectId(),
    path: stored,
    mimeType: type.mime,
    size: file.size,
    originalName: safeName(file.originalname),
    caption: caption || undefined,
    uploadedBy: req.user._id as mongoose.Types.ObjectId,
    uploadedAt: new Date()
  };
};

/** Removes a file written by storeUpload whose record update did not go through. */
export const discardUpload = async (stored: string) => {
  try {
    await fs.unlink(path.join(UPLOAD_ROOT, stored));
  } catch (error: any) {
    logger.warn('Could not remove unused upload', { stored, code: error?.code });
  }
};

/** Streams a stored file with a server-chosen download name. */
export const sendStoredFile = (res: Response, file: Pick<IStoredFile, 'path' | 'mimeType'> | undefined, downloadName: string) => {
  if (!file || !STORED_PATH.test(file.path)) throw notFound('File not found');
  const ext = file.path.slice(file.path.lastIndexOf('.') + 1);
  const name = `${downloadName.replace(/[^A-Za-z0-9._-]/g, '_')}.${ext}`;
  const disposition = ext === 'pdf' ? 'attachment' : 'inline';
  res.sendFile(
    file.path,
    {
      root: UPLOAD_ROOT,
      headers: {
        'Content-Type': file.mimeType,
        'Content-Disposition': `${disposition}; filename="${name}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    },
    error => {
      if (!error) return;
      logger.warn('Stored file could not be sent', { stored: file.path, code: (error as NodeJS.ErrnoException).code });
      if (!res.headersSent) res.status(404).json({ success: false, message: 'File not found' });
    }
  );
};
