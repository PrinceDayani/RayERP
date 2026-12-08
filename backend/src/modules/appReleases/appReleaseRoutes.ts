import { NextFunction, Request, Response, Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { randomUUID } from 'crypto';
import { ABIS } from './AppRelease';
import { RELEASES_DIR, downloadRelease, latestRelease, publishRelease, requirePublishToken } from './appReleaseController';

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const MAX_APK_BYTES = 200 * 1024 * 1024;
const skipInDevelopment = () => process.env.NODE_ENV === 'development';

const checkLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: 120,
  message: { success: false, message: 'Too many update checks. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevelopment
});

// A site crew can share one connection, so this allows a crew-sized burst of downloads per address
const downloadLimiter = rateLimit({
  windowMs: ONE_HOUR,
  max: 60,
  message: { success: false, message: 'Too many downloads. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInDevelopment
});

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, RELEASES_DIR),
    filename: (_req, _file, cb) => cb(null, `${randomUUID()}.part`)
  }),
  limits: { fileSize: MAX_APK_BYTES, files: ABIS.length, fields: 5 },
  fileFilter: (_req, file, cb) => cb(null, file.originalname.toLowerCase().endsWith('.apk'))
});

// Upload errors (too large, unknown field) are the publisher's mistake, not a server failure
const receiveApks = (req: Request, res: Response, next: NextFunction) =>
  upload.fields(ABIS.map(name => ({ name, maxCount: 1 })))(req, res, (error?: unknown) => {
    if (error instanceof multer.MulterError) {
      return res.status(400).json({ success: false, code: error.code, message: error.message });
    }
    return next(error);
  });

const router = Router();

// Newest release of an app, with the APK for the phone's CPU type (?abi=), or null; public
router.get('/:app/latest', checkLimiter, latestRelease);
// The APK of one release; public, like any app download link
router.get('/:app/:build/:abi/download', downloadLimiter, downloadRelease);
// Publish a release (X-Publish-Token); older releases beyond the newest few are removed
router.post('/:app', requirePublishToken, receiveApks, publishRelease);

export default router;
