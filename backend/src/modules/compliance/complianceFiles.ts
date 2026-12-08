import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import multer from 'multer';
import { NextFunction, Request, Response } from 'express';
import { UPLOADS_DIR } from '../../middleware/upload.middleware';
import { logger } from '../../utils/logger';

// Guarantee scans, policies and certificates: on the private uploads volume, never served
// statically, read back only through the authenticated download endpoint.
export const COMPLIANCE_UPLOAD_DIR = path.join(UPLOADS_DIR, 'compliance');
fs.mkdirSync(COMPLIANCE_UPLOAD_DIR, { recursive: true });

const MAX_BYTES = 10 * 1024 * 1024;
const STORED_NAME = /^[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/;

const receive = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 20 }
}).single('file');

/** Reads one multipart file field named "file" into memory; 400 for an oversized or extra file. */
export const receiveComplianceFile = (req: Request, res: Response, next: NextFunction) =>
  receive(req, res, (err?: any) => {
    if (err instanceof multer.MulterError) {
      const message = err.code === 'LIMIT_FILE_SIZE' ? 'Files must be 10 MB or smaller' : err.message;
      return res.status(400).json({ success: false, message });
    }
    if (err) return next(err);
    next();
  });

// The declared MIME type and name are client-supplied; the type is decided from the bytes.
const detectType = (buf: Buffer): { ext: string; mime: string } | null => {
  if (buf.length >= 5 && buf.toString('latin1', 0, 5) === '%PDF-') return { ext: '.pdf', mime: 'application/pdf' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', mime: 'image/jpeg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: '.png', mime: 'image/png' };
  }
  if (buf.length >= 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') {
    return { ext: '.webp', mime: 'image/webp' };
  }
  return null;
};

/** The uploader's file name, for display only: no path, no control or quote characters, our extension. */
const displayName = (original: string, ext: string): string => {
  const base = path
    .basename(String(original || ''))
    .replace(/\.[^.]*$/, '')
    .replace(/[\u0000-\u001f\u007f"\\/<>|:*?]/g, '')
    .trim()
    .slice(0, 150);
  return `${base || 'document'}${ext}`;
};

export interface StoredFile {
  fileName: string;
  storedName: string;
  mimeType: string;
  size: number;
}

/** Saves an accepted upload under a server-generated name, or explains why it was refused. */
export const storeComplianceFile = async (file: Express.Multer.File): Promise<StoredFile | { error: string }> => {
  const type = detectType(file.buffer);
  if (!type) return { error: 'Attach a PDF, JPEG, PNG or WebP file' };
  const storedName = `${crypto.randomUUID()}${type.ext}`;
  await fs.promises.writeFile(path.join(COMPLIANCE_UPLOAD_DIR, storedName), file.buffer, { flag: 'wx' });
  return { fileName: displayName(file.originalname, type.ext), storedName, mimeType: type.mime, size: file.size };
};

/** Absolute path of a stored file, or null for a name this module could not have generated. */
export const complianceFilePath = (storedName: string): string | null =>
  STORED_NAME.test(storedName) ? path.join(COMPLIANCE_UPLOAD_DIR, storedName) : null;

export const removeComplianceFile = async (storedName: string): Promise<void> => {
  const filePath = complianceFilePath(storedName);
  if (!filePath) return;
  try {
    await fs.promises.unlink(filePath);
  } catch (error: any) {
    if (error?.code !== 'ENOENT') logger.warn('Could not remove compliance file', { storedName, message: error?.message });
  }
};
