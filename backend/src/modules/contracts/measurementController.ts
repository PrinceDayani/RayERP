import { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import multer from 'multer';
import { Types } from 'mongoose';
import Measurement, { IDimensionRow, MeasurementScope } from './Measurement';
import BOQ from '../../models/BOQ';
import WorkOrder from '../../models/WorkOrder';
import User from '../../models/User';
import { generateDocumentNumber } from '../../utils/journalNumberGenerator';
import { logger } from '../../utils/logger';
import {
  ContractError, WO_BILLABLE_STATUSES, assertNotOwnSubmission, assertProjectAccess, badRequest, businessDate, conflict,
  handler, inTransaction, nonNegative, notFound, objectId, oneOf, optionalObjectId, pagination, paramId, positiveNumber,
  queryEnum, requiredProject, round3, sameId, sendPage, text
} from './contractsHelpers';
import { MEASURABLE_BOQ_STATUSES, applyExecutedQuantity } from './boqExecution';

const MAX_DIMENSION_ROWS = 100;
const FACTORS = ['nos', 'length', 'breadth', 'depth'] as const;
const EDITABLE = ['draft', 'rejected'];
const MAX_PHOTOS = 6;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

// Measurement photos live under the private uploads root (the persistent volume in production),
// never under a statically served folder, and are read back only through getMeasurementPhoto.
const UPLOAD_ROOT = path.join(process.cwd(), 'uploads');
const PHOTO_DIR = 'contracts';
const STORED_PHOTO = /^contracts\/[a-f\d]{24}-[a-f\d]{16}\.(jpg|png|webp)$/;
const PHOTO_ID = /^[a-f\d]{16}$/;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The file's own bytes decide its type; the client's declared content type is not trusted.
const PHOTO_TYPES: { ext: string; matches: (b: Buffer) => boolean }[] = [
  { ext: 'jpg', matches: b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: 'png', matches: b => b.length > 8 && b.subarray(0, 8).equals(PNG_SIGNATURE) },
  { ext: 'webp', matches: b => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' }
];

const POPULATE_USERS = [
  { path: 'measuredBy', select: 'name email' },
  { path: 'checkedBy', select: 'name email' },
  { path: 'createdBy', select: 'name email' },
  { path: 'workOrder', select: 'woNumber title subcontractorName' }
];

/** Each row's quantity is the product of the factors given (nos x length x breadth x depth). */
const parseDimensions = (value: unknown): IDimensionRow[] => {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw badRequest('dimensions must be a list');
  if (value.length > MAX_DIMENSION_ROWS) throw badRequest(`A measurement can have at most ${MAX_DIMENSION_ROWS} dimension rows`);
  return value.map((raw: any, index) => {
    if (typeof raw !== 'object' || raw === null) throw badRequest(`Dimension row ${index + 1} is not valid`);
    const row: IDimensionRow = {
      description: text(raw.description, `Row ${index + 1} description`, 200),
      deduct: raw.deduct === true,
      quantity: 0
    };
    let product = 1;
    let factors = 0;
    for (const key of FACTORS) {
      const value = raw[key];
      if (value === undefined || value === null || value === '') continue;
      const n = positiveNumber(value, `Row ${index + 1} ${key}`, 1e7);
      row[key] = n;
      product *= n;
      factors++;
    }
    if (!factors) throw badRequest(`Dimension row ${index + 1} needs at least one of nos, length, breadth or depth`);
    row.quantity = round3(product);
    return row;
  });
};

interface Target {
  scope: MeasurementScope;
  boq?: Types.ObjectId;
  boqItemId?: Types.ObjectId;
  workOrder?: Types.ObjectId;
  woItemId?: Types.ObjectId;
  itemCode?: string;
  itemDescription: string;
  unit: string;
}

/** The BOQ item (client) or work-order item (subcontract) being measured; the unit comes from it. */
const resolveTarget = async (project: Types.ObjectId, body: any): Promise<Target> => {
  const scope = oneOf(body.scope ?? 'client', ['client', 'subcontract'] as const, 'scope');
  if (scope === 'client') {
    const boqId = objectId(body.boq, 'boq');
    const itemId = objectId(body.boqItemId, 'boqItemId');
    const boq = await BOQ.findOne({ _id: boqId, project }).select('status items').lean();
    if (!boq) throw notFound('BOQ');
    if (!(MEASURABLE_BOQ_STATUSES as readonly string[]).includes(boq.status)) {
      throw conflict('Measurements can be recorded only against an approved or active BOQ');
    }
    const item: any = boq.items.find((entry: any) => sameId(entry._id, itemId));
    if (!item) throw notFound('BOQ item');
    return {
      scope, boq: boqId, boqItemId: itemId, workOrder: undefined, woItemId: undefined,
      itemCode: item.itemCode, itemDescription: item.description, unit: item.unit
    };
  }
  const woId = objectId(body.workOrder, 'workOrder');
  const woItemId = objectId(body.woItemId, 'woItemId');
  const wo = await WorkOrder.findOne({ _id: woId, project }).select('woNumber status boq items').lean();
  if (!wo) throw notFound('Work order');
  if (!WO_BILLABLE_STATUSES.includes(wo.status)) throw conflict('Work can be measured only on an approved, issued or running work order');
  const item: any = wo.items.find((entry: any) => sameId(entry._id, woItemId));
  if (!item) throw notFound('Work order item');
  return {
    scope,
    workOrder: woId,
    woItemId,
    boq: item.boqItemId && wo.boq ? (wo.boq as Types.ObjectId) : undefined,
    boqItemId: item.boqItemId && wo.boq ? item.boqItemId : undefined,
    itemCode: wo.woNumber,
    itemDescription: item.description,
    unit: item.unit
  };
};

/** Every editable field of an entry, validated; quantity from the dimension rows or the direct quantity. */
const parseEntry = async (project: Types.ObjectId, body: any, userId: unknown) => {
  const target = await resolveTarget(project, body);
  const dimensions = parseDimensions(body.dimensions);
  let quantity: number;
  let directQuantity: number | undefined;
  if (dimensions.length) {
    quantity = round3(dimensions.reduce((sum, row) => sum + (row.deduct ? -row.quantity : row.quantity), 0));
  } else {
    directQuantity = round3(nonNegative(body.directQuantity, 'directQuantity', 1e9));
    quantity = directQuantity;
  }
  if (!(quantity > 0)) throw badRequest('The measured quantity must be above 0');

  const measuredBy = optionalObjectId(body.measuredBy, 'measuredBy') ?? new Types.ObjectId(String(userId));
  if (!sameId(measuredBy, userId) && !(await User.exists({ _id: measuredBy }))) throw badRequest('measuredBy is not a known user');

  return {
    ...target,
    date: businessDate(body.date, 'date')!,
    location: text(body.location, 'location', 200),
    description: text(body.description, 'description', 1000),
    remarks: text(body.remarks, 'remarks', 1000),
    dimensions,
    directQuantity,
    quantity,
    measuredBy
  };
};

/** Loads an entry and checks the caller can access its project. */
const loadForCaller = async (req: Request) => {
  const id = paramId(req, 'Measurement');
  const entry = await Measurement.findById(id);
  if (!entry) throw notFound('Measurement');
  await assertProjectAccess(req.user, entry.project);
  return entry;
};

export const listMeasurements = handler('list measurements', async (req, res) => {
  const project = await requiredProject(req);
  const { page, limit, skip } = pagination(req);
  const filter: Record<string, unknown> = { project };
  const status = queryEnum(req, 'status', ['draft', 'submitted', 'verified', 'rejected'] as const);
  if (status) filter.status = status;
  const scope = queryEnum(req, 'scope', ['client', 'subcontract'] as const);
  if (scope) filter.scope = scope;
  const workOrder = optionalObjectId(req.query.workOrder, 'workOrder');
  if (workOrder) filter.workOrder = workOrder;
  const boqItemId = optionalObjectId(req.query.boqItemId, 'boqItemId');
  if (boqItemId) filter.boqItemId = boqItemId;
  const billed = queryEnum(req, 'billed', ['yes', 'no'] as const);
  if (billed === 'yes') filter.$or = [{ raBill: { $ne: null } }, { subcontractBill: { $ne: null } }];
  if (billed === 'no') { filter.raBill = null; filter.subcontractBill = null; }

  const [items, total] = await Promise.all([
    Measurement.find(filter).sort({ date: -1, createdAt: -1 }).skip(skip).limit(limit).populate(POPULATE_USERS).lean(),
    Measurement.countDocuments(filter)
  ]);
  sendPage(res, items, total, page, limit);
});

export const getMeasurement = handler('load the measurement', async (req, res) => {
  const entry = await loadForCaller(req);
  await entry.populate([...POPULATE_USERS, { path: 'raBill', select: 'raNumber billNumber status' }, { path: 'subcontractBill', select: 'billNumber sequence status' }]);
  res.json({ success: true, data: entry });
});

export const createMeasurement = handler('record the measurement', async (req, res) => {
  const body = req.body || {};
  const project = objectId(body.project, 'project');
  await assertProjectAccess(req.user, project);
  const fields = await parseEntry(project, body, req.user._id);
  const mbNumber = await generateDocumentNumber('MB');
  const entry = await Measurement.create({ ...fields, project, mbNumber, status: 'draft', createdBy: req.user._id });
  logger.info('Measurement recorded', { measurementId: String(entry._id), project: String(project), scope: entry.scope });
  res.status(201).json({ success: true, data: entry });
});

export const updateMeasurement = handler('update the measurement', async (req, res) => {
  const entry = await loadForCaller(req);
  if (!EDITABLE.includes(entry.status)) throw conflict('Only draft or rejected entries can be edited');
  const fields = await parseEntry(entry.project as Types.ObjectId, req.body || {}, req.user._id);
  entry.set({ ...fields, directQuantity: fields.directQuantity, status: 'draft' });
  await entry.save();
  res.json({ success: true, data: entry });
});

export const deleteMeasurement = handler('delete the measurement', async (req, res) => {
  const entry = await loadForCaller(req);
  if (!EDITABLE.includes(entry.status)) throw conflict('Only draft or rejected entries can be deleted');
  const deleted = await Measurement.deleteOne({ _id: entry._id, status: { $in: EDITABLE } });
  if (!deleted.deletedCount) throw conflict('The entry changed meanwhile; reload and retry');
  for (const photo of entry.photos) {
    if (STORED_PHOTO.test(photo.path)) {
      await fs.unlink(path.join(UPLOAD_ROOT, photo.path)).catch(error =>
        logger.warn('Measurement photo file could not be removed', { measurementId: String(entry._id), code: error?.code }));
    }
  }
  res.json({ success: true, message: 'Measurement deleted' });
});

export const submitMeasurement = handler('submit the measurement', async (req, res) => {
  const entry = await loadForCaller(req);
  const updated = await Measurement.findOneAndUpdate(
    { _id: entry._id, status: { $in: EDITABLE } },
    { $set: { status: 'submitted', submittedBy: req.user._id, submittedAt: new Date() } },
    { new: true }
  );
  if (!updated) throw conflict('Only draft or rejected entries can be submitted');
  res.json({ success: true, data: updated });
});

/** Verifying a client entry adds its quantity to the BOQ item's executed quantity, in one transaction. */
export const verifyMeasurement = handler('verify the measurement', async (req, res) => {
  const current = await loadForCaller(req);
  await assertNotOwnSubmission(req.user, [current.measuredBy, current.createdBy], 'verify');
  const entry = await inTransaction(async session => {
    const doc = await Measurement.findById(current._id).session(session);
    if (!doc || doc.status !== 'submitted') throw conflict('Only submitted entries can be verified');
    doc.status = 'verified';
    doc.checkedBy = req.user._id;
    doc.verifiedAt = new Date();
    if (doc.scope === 'client') await applyExecutedQuantity(doc.boq!, doc.boqItemId!, doc.quantity, session);
    await doc.save({ session });
    return doc;
  });
  logger.info('Measurement verified', { measurementId: String(entry._id), verifiedBy: String(req.user._id) });
  res.json({ success: true, data: entry });
});

export const rejectMeasurement = handler('reject the measurement', async (req, res) => {
  const entry = await loadForCaller(req);
  const reason = text(req.body?.reason, 'reason', 500, true);
  const updated = await Measurement.findOneAndUpdate(
    { _id: entry._id, status: 'submitted' },
    { $set: { status: 'rejected', rejectedBy: req.user._id, rejectedAt: new Date(), rejectionReason: reason } },
    { new: true }
  );
  if (!updated) throw conflict('Only submitted entries can be rejected');
  res.json({ success: true, data: updated });
});

/** Sends a verified, unbilled entry back for correction and takes its quantity off the BOQ item. */
export const reopenMeasurement = handler('reopen the measurement', async (req, res) => {
  const current = await loadForCaller(req);
  const reason = text(req.body?.reason, 'reason', 500, true);
  const entry = await inTransaction(async session => {
    const doc = await Measurement.findById(current._id).session(session);
    if (!doc || doc.status !== 'verified') throw conflict('Only verified entries can be reopened');
    if (doc.raBill || doc.subcontractBill) throw conflict('This entry is on a bill; cancel or return the bill first');
    if (doc.scope === 'client') await applyExecutedQuantity(doc.boq!, doc.boqItemId!, -doc.quantity, session);
    doc.status = 'rejected';
    doc.rejectedBy = req.user._id;
    doc.rejectedAt = new Date();
    doc.rejectionReason = `Reopened after verification: ${reason}`;
    doc.checkedBy = undefined;
    doc.verifiedAt = undefined;
    await doc.save({ session });
    return doc;
  });
  logger.info('Measurement reopened', { measurementId: String(entry._id), by: String(req.user._id) });
  res.json({ success: true, data: entry });
});

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields: 2 }
}).single('photo');

/** Multipart parser for uploadMeasurementPhoto; turns multer's limit errors into 4xx replies. */
export const receiveMeasurementPhoto = (req: Request, res: Response, next: NextFunction) => {
  photoUpload(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      return error.code === 'LIMIT_FILE_SIZE'
        ? res.status(413).json({ success: false, message: 'Photo must be 5 MB or smaller' })
        : res.status(400).json({ success: false, message: `Invalid photo upload: ${error.message}` });
    }
    next(error);
  });
};

export const uploadMeasurementPhoto = handler('upload the photo', async (req, res) => {
  const entry = await loadForCaller(req);
  const file = req.file;
  if (!file) throw badRequest('photo file is required');
  const type = PHOTO_TYPES.find(t => t.matches(file.buffer));
  if (!type) throw new ContractError(415, 'Photo must be a JPEG, PNG or WebP image');
  if (!EDITABLE.includes(entry.status)) throw conflict('Photos can be added only to draft or rejected entries');
  if (entry.photos.length >= MAX_PHOTOS) throw conflict(`At most ${MAX_PHOTOS} photos per entry`);

  const photoId = crypto.randomBytes(8).toString('hex');
  const stored = `${PHOTO_DIR}/${entry._id}-${photoId}.${type.ext}`;
  await fs.mkdir(path.join(UPLOAD_ROOT, PHOTO_DIR), { recursive: true });
  await fs.writeFile(path.join(UPLOAD_ROOT, stored), file.buffer, { flag: 'wx' });
  const updated = await Measurement.updateOne(
    { _id: entry._id, status: { $in: EDITABLE }, [`photos.${MAX_PHOTOS - 1}`]: { $exists: false } },
    { $push: { photos: { photoId, path: stored, size: file.size, uploadedBy: req.user._id, uploadedAt: new Date() } } }
  );
  if (!updated.modifiedCount) {
    await fs.unlink(path.join(UPLOAD_ROOT, stored));
    throw conflict('The entry changed meanwhile; reload and retry');
  }
  logger.info('Measurement photo stored', { measurementId: String(entry._id), bytes: file.size });
  res.status(201).json({ success: true, data: { photoId } });
});

export const getMeasurementPhoto = handler('read the photo', async (req, res) => {
  const id = paramId(req, 'Photo');
  const photoId = String(req.params.photoId || '');
  if (!PHOTO_ID.test(photoId)) throw notFound('Photo');
  const entry = await Measurement.findById(id).select('project photos').lean();
  if (!entry) throw notFound('Photo');
  await assertProjectAccess(req.user, entry.project);
  const stored = entry.photos.find(photo => photo.photoId === photoId)?.path;
  if (!stored || !STORED_PHOTO.test(stored)) throw notFound('Photo');
  res.sendFile(stored, { root: UPLOAD_ROOT, headers: { 'Cache-Control': 'private, no-store' } }, (error: NodeJS.ErrnoException | undefined) => {
    if (!error) return;
    logger.warn('Measurement photo could not be sent', { measurementId: String(id), code: error.code });
    if (!res.headersSent) res.status(404).json({ success: false, message: 'Photo not found' });
  });
});

export const deleteMeasurementPhoto = handler('remove the photo', async (req, res) => {
  const entry = await loadForCaller(req);
  const photoId = String(req.params.photoId || '');
  const photo = PHOTO_ID.test(photoId) ? entry.photos.find(p => p.photoId === photoId) : undefined;
  if (!photo) throw notFound('Photo');
  if (!EDITABLE.includes(entry.status)) throw conflict('Photos can be removed only from draft or rejected entries');
  const updated = await Measurement.updateOne({ _id: entry._id, status: { $in: EDITABLE } }, { $pull: { photos: { photoId } } });
  if (!updated.modifiedCount) throw conflict('The entry changed meanwhile; reload and retry');
  if (STORED_PHOTO.test(photo.path)) {
    await fs.unlink(path.join(UPLOAD_ROOT, photo.path)).catch(error =>
      logger.warn('Measurement photo file could not be removed', { measurementId: String(entry._id), code: error?.code }));
  }
  res.json({ success: true, message: 'Photo removed' });
});
