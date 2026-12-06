//path: backend/src/middleware/upload.middleware.ts

import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { logger } from '../utils/logger';

// Private uploads (attachments, documents, project files): not served statically.
export const UPLOADS_DIR = path.join(__dirname, '../../uploads');
// Served by the API at /uploads, so only inert file types may land here.
export const PUBLIC_UPLOADS_DIR = path.join(__dirname, '../../public/uploads');
const AVATAR_DIR = path.join(PUBLIC_UPLOADS_DIR, 'avatars');
// Employee documents (ID scans, certificates): private, read back only through the
// authenticated download endpoint.
export const HR_DOCUMENTS_SUBDIR = 'hr-documents';
const HR_DOCUMENTS_DIR = path.join(UPLOADS_DIR, HR_DOCUMENTS_SUBDIR);

for (const dir of [UPLOADS_DIR, AVATAR_DIR, HR_DOCUMENTS_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

const badRequest = (message: string) => Object.assign(new Error(message), { statusCode: 400 });

// Server-side name: random, with the extension taken from the allow-list, never from the client.
const generatedName = (ext: string) => `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;

/**
 * Absolute path of an upload URL ("/uploads/<name>") under [root], or null when the URL
 * would resolve outside [root]. Stored URLs are data, so never join them to a path unchecked.
 */
export const resolveUploadUrl = (url: unknown, root: string = PUBLIC_UPLOADS_DIR): string | null => {
  if (typeof url !== 'string' || !url.startsWith('/uploads/')) return null;
  const base = path.resolve(root);
  const resolved = path.resolve(base, url.slice('/uploads/'.length));
  return resolved.startsWith(base + path.sep) ? resolved : null;
};

// Extension -> MIME types accepted for it. Anything else is rejected.
const ATTACHMENT_TYPES: Record<string, string[]> = {
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.gif': ['image/gif'],
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.xls': ['application/vnd.ms-excel'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.txt': ['text/plain'],
  '.zip': ['application/zip', 'application/x-zip-compressed']
};

const attachmentExt = (file: Express.Multer.File): string | null => {
  const ext = path.extname(file.originalname).toLowerCase();
  return ATTACHMENT_TYPES[ext]?.includes(file.mimetype) ? ext : null;
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    cb(null, generatedName(attachmentExt(file) ?? ''));
  }
});

export const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 }, // 10MB
  fileFilter: (req, file, cb) => {
    if (attachmentExt(file)) {
      return cb(null, true);
    }
    cb(badRequest('Invalid file type'));
  }
});

// Employee documents: the types the profile page offers, up to 10 MB, random server-side names.
const HR_DOCUMENT_TYPES: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png']
};

const hrDocumentExt = (file: Express.Multer.File): string | null => {
  const ext = path.extname(file.originalname).toLowerCase();
  return HR_DOCUMENT_TYPES[ext]?.includes(file.mimetype) ? ext : null;
};

const hrDocumentMulter = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, HR_DOCUMENTS_DIR),
    filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${hrDocumentExt(file) ?? ''}`)
  }),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (hrDocumentExt(file)) return cb(null, true);
    cb(badRequest('Documents must be PDF, Word, JPEG or PNG files'));
  }
});

// Runs a multer handler and answers 400 for a rejected file instead of passing it on as a 500.
const rejectBadUploads = (handler: (req: Request, res: Response, cb: (err?: any) => void) => void, tooLarge: string) =>
  (req: Request, res: Response, next: NextFunction) =>
    handler(req, res, (err?: any) => {
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ success: false, message: err.code === 'LIMIT_FILE_SIZE' ? tooLarge : err.message });
      }
      if (err?.statusCode === 400) {
        return res.status(400).json({ success: false, message: err.message });
      }
      next(err);
    });

/** Accepts one employee document in [field], saved privately under uploads/hr-documents. */
export const uploadHrDocument = (field: string) =>
  rejectBadUploads(hrDocumentMulter.single(field), 'Documents must be 10 MB or smaller');

/**
 * Where an Employee.documents[].url lives on disk, or null when no file is there. New records
 * hold "hr-documents/<name>" under the private uploads root; older ones hold "/uploads/<name>",
 * written to the private root, the public uploads root or public/uploads/documents.
 */
export const resolveHrDocumentPath = (url: unknown): string | null => {
  if (typeof url !== 'string') return null;
  const candidates = url.startsWith(`${HR_DOCUMENTS_SUBDIR}/`)
    ? [resolveUploadUrl(`/uploads/${url}`, UPLOADS_DIR)]
    : [
        resolveUploadUrl(url, UPLOADS_DIR),
        resolveUploadUrl(url, PUBLIC_UPLOADS_DIR),
        resolveUploadUrl(`/uploads/${path.posix.basename(url)}`, path.join(PUBLIC_UPLOADS_DIR, 'documents'))
      ];
  return candidates.find((candidate): candidate is string => !!candidate && fs.existsSync(candidate)) ?? null;
};

// Avatars are served publicly: JPEG, PNG and WebP only, never SVG or HTML.
const AVATAR_TYPES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp'
};
const AVATAR_MAX_BYTES = 5 * 1024 * 1024;

const avatarMulter = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, AVATAR_DIR),
    filename: (req, file, cb) => cb(null, `avatar-${generatedName(AVATAR_TYPES[file.mimetype])}`)
  }),
  limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (AVATAR_TYPES[file.mimetype]) return cb(null, true);
    cb(badRequest('Profile photos must be JPEG, PNG or WebP'));
  }
});

// The declared MIME type is client-supplied, so the file's leading bytes must agree with it.
const hasImageSignature = (filePath: string, mimetype: string): boolean => {
  const head = Buffer.alloc(12);
  const fd = fs.openSync(filePath, 'r');
  try {
    fs.readSync(fd, head, 0, 12, 0);
  } finally {
    fs.closeSync(fd);
  }
  switch (mimetype) {
    case 'image/jpeg':
      return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    case 'image/png':
      return head.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/webp':
      return head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WEBP';
    default:
      return false;
  }
};

/** Accepts one avatar image in [field], saved under /uploads/avatars with a server-side name. */
export const uploadAvatarImage = (field: string) => {
  const receive = rejectBadUploads(avatarMulter.single(field), 'Profile photo must be 5 MB or smaller');
  return (req: Request, res: Response, next: NextFunction) =>
    receive(req, res, (err?: any) => {
      if (err) return next(err);
      if (!req.file) return next();
      let valid: boolean;
      try {
        valid = hasImageSignature(req.file.path, req.file.mimetype);
      } catch (readError) {
        return next(readError);
      }
      if (!valid) {
        const rejected = req.file.path;
        fs.unlink(rejected, unlinkError => {
          if (unlinkError) logger.warn('Could not remove rejected avatar upload', { message: unlinkError.message });
        });
        return res.status(400).json({ success: false, message: 'The file is not a valid JPEG, PNG or WebP image' });
      }
      next();
    });
};
