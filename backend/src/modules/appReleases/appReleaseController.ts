import { NextFunction, Request, Response } from 'express';
import { createHash, timingSafeEqual } from 'crypto';
import fs from 'fs';
import path from 'path';
import AppRelease, { ABIS, APP_NAMES, Abi, AppName, IAppRelease, IAppReleaseFile } from './AppRelease';
import { UPLOADS_DIR } from '../../middleware/upload.middleware';
import { logger } from '../../utils/logger';

// Under the uploads root, which is on the persistent volume in production
export const RELEASES_DIR = path.join(UPLOADS_DIR, 'app-releases');
fs.mkdirSync(RELEASES_DIR, { recursive: true });

const KEEP_RELEASES = 3;
const MAX_NOTES_LENGTH = 1000;
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;
// Every APK is a zip archive
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ success: false, code, message });

export const isAppName = (value: unknown): value is AppName => APP_NAMES.includes(value as AppName);
export const isAbi = (value: unknown): value is Abi => ABIS.includes(value as Abi);

// Digests are equal length whatever the input, so timingSafeEqual never sees a length mismatch.
const digest = (value: string) => createHash('sha256').update(value, 'utf8').digest();

/** Publishing is open only while APP_PUBLISH_TOKEN is set, and only to requests that send it. */
export const requirePublishToken = (req: Request, res: Response, next: NextFunction) => {
  const token = process.env.APP_PUBLISH_TOKEN;
  if (!token) return fail(res, 503, 'PUBLISHING_DISABLED', 'Publishing app releases is not set up.');
  if (!timingSafeEqual(digest(req.get('X-Publish-Token') ?? ''), digest(token))) {
    logger.warn(`App release publish refused from ${req.ip || 'unknown'}: wrong publish token`);
    return fail(res, 401, 'INVALID_PUBLISH_TOKEN', 'Wrong publish token.');
  }
  return next();
};

/** The APK for the phone's CPU type, else the universal one. */
const fileFor = (release: Pick<IAppRelease, 'files'>, abi?: string): IAppReleaseFile | null =>
  release.files.find(file => file.abi === abi) ?? release.files.find(file => file.abi === 'universal') ?? null;

const hashFile = (filePath: string): Promise<string> =>
  new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    fs.createReadStream(filePath)
      .on('data', chunk => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });

const startsLikeApk = async (filePath: string): Promise<boolean> => {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const head = Buffer.alloc(ZIP_MAGIC.length);
    await handle.read(head, 0, head.length, 0);
    return head.equals(ZIP_MAGIC);
  } finally {
    await handle.close();
  }
};

/** Keeps the newest few releases of an app; older records and their APKs are removed. */
const pruneOldReleases = async (app: AppName) => {
  try {
    const old = await AppRelease.find({ app }).sort({ build: -1 }).skip(KEEP_RELEASES).lean();
    for (const release of old) {
      await Promise.all(release.files.map(file => fs.promises.rm(path.join(RELEASES_DIR, file.fileName), { force: true })));
      await AppRelease.deleteOne({ _id: release._id });
    }
    if (old.length > 0) logger.info(`Removed ${old.length} old ${app} release(s)`);
  } catch (error: any) {
    logger.error(`Removing old ${app} releases failed: ${error.message}`);
  }
};

// GET /api/app-releases/:app/latest?abi=arm64-v8a
export const latestRelease = async (req: Request, res: Response) => {
  const { app } = req.params;
  if (!isAppName(app)) return fail(res, 404, 'UNKNOWN_APP', 'Unknown app.');
  const abi = typeof req.query.abi === 'string' ? req.query.abi : undefined;

  try {
    const release = await AppRelease.findOne({ app }).sort({ build: -1 }).lean();
    const file = release ? fileFor(release, abi) : null;
    if (!release || !file) return res.status(200).json({ success: true, data: null });

    return res.status(200).json({
      success: true,
      data: {
        version: release.version,
        build: release.build,
        notes: release.notes ?? null,
        publishedAt: release.publishedAt,
        abi: file.abi,
        size: file.size,
        sha256: file.sha256,
        path: `/api/app-releases/${app}/${release.build}/${file.abi}/download`
      }
    });
  } catch (error: any) {
    logger.error(`Checking the latest ${app} release failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not check for updates.' });
  }
};

// GET /api/app-releases/:app/:build/:abi/download
export const downloadRelease = async (req: Request, res: Response) => {
  const { app, abi } = req.params;
  const build = Number(req.params.build);
  if (!isAppName(app) || !isAbi(abi) || !Number.isInteger(build) || build < 1) {
    return fail(res, 404, 'RELEASE_NOT_FOUND', 'Release not found.');
  }

  try {
    const release = await AppRelease.findOne({ app, build }).lean();
    const file = release?.files.find(candidate => candidate.abi === abi);
    if (!release || !file) return fail(res, 404, 'RELEASE_NOT_FOUND', 'Release not found.');

    const filePath = path.join(RELEASES_DIR, file.fileName);
    if (!fs.existsSync(filePath)) {
      logger.error(`APK for ${app} build ${build} (${abi}) is missing from storage`);
      return fail(res, 404, 'RELEASE_NOT_FOUND', 'Release not found.');
    }
    return res.download(filePath, `${app}-${release.version}-${abi}.apk`);
  } catch (error: any) {
    logger.error(`Downloading ${app} build ${build} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not download the update.' });
  }
};

// POST /api/app-releases/:app  (multipart: version, build, notes, and one APK per CPU type field)
export const publishRelease = async (req: Request, res: Response) => {
  const uploaded = Object.values((req.files ?? {}) as Record<string, Express.Multer.File[]>).flat();
  const kept: string[] = [];
  const discard = () =>
    Promise.all([...uploaded.map(file => file.path), ...kept].map(filePath => fs.promises.rm(filePath, { force: true })));

  const { app } = req.params;
  const version = typeof req.body?.version === 'string' ? req.body.version.trim() : '';
  const build = Number(req.body?.build);
  const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, MAX_NOTES_LENGTH) : '';

  try {
    if (!isAppName(app)) {
      await discard();
      return fail(res, 404, 'UNKNOWN_APP', 'Unknown app.');
    }
    if (!VERSION_PATTERN.test(version) || !Number.isInteger(build) || build < 1) {
      await discard();
      return fail(res, 400, 'INVALID_RELEASE', 'A version like 1.2.3 and a whole-number build are required.');
    }
    if (uploaded.length === 0) {
      await discard();
      return fail(res, 400, 'NO_APK', `Attach at least one .apk as one of: ${ABIS.join(', ')}.`);
    }
    for (const file of uploaded) {
      if (!(await startsLikeApk(file.path))) {
        await discard();
        return fail(res, 400, 'NOT_AN_APK', `${file.fieldname} is not an APK file.`);
      }
    }
    const latest = await AppRelease.findOne({ app }).sort({ build: -1 }).select('build').lean();
    if (latest && build <= latest.build) {
      await discard();
      return fail(res, 409, 'BUILD_NOT_NEWER', `The build must be higher than ${latest.build}.`);
    }

    const files: IAppReleaseFile[] = [];
    for (const file of uploaded) {
      const sha256 = await hashFile(file.path);
      const fileName = `${app}-${build}-${file.fieldname}.apk`;
      const finalPath = path.join(RELEASES_DIR, fileName);
      await fs.promises.rename(file.path, finalPath);
      kept.push(finalPath);
      files.push({ abi: file.fieldname as Abi, fileName, size: file.size, sha256 });
    }
    await AppRelease.create({ app, version, build, notes: notes || undefined, files });
    logger.info(`Published ${app} ${version} (build ${build}): ${files.map(file => file.abi).join(', ')}`);
    await pruneOldReleases(app);

    return res.status(201).json({
      success: true,
      data: { app, version, build, files: files.map(({ abi, size, sha256 }) => ({ abi, size, sha256 })) }
    });
  } catch (error: any) {
    await discard();
    logger.error(`Publishing ${app} build ${build} failed: ${error.message}`);
    return res.status(500).json({ success: false, message: 'Could not publish the release.' });
  }
};
