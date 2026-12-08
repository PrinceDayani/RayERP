import { Request, Response } from 'express';
import mongoose from 'mongoose';
import InspectionRequest, { IInspectionRequest, INSPECTION_RESULTS, INSPECTION_STATUSES } from './InspectionRequest';
import InspectionTestPlan from '../itp/InspectionTestPlan';
import User from '../../../models/User';
import { NCR_SEVERITIES } from '../ncr/NonConformanceReport';
import { createNcrRecord } from '../ncr/ncrController';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { hasPermission, isAdmin } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { assertProjectAccess, projectFilter } from '../shared/access';
import {
  badRequest,
  conflict,
  dateTime,
  dayRange,
  escapeRegex,
  forbidden,
  handle,
  notFound,
  objectId,
  oneOf,
  optionalObjectId,
  optionalOneOf,
  pageOf,
  paged,
  paramId,
  queryString,
  requiredText,
  text
} from '../shared/http';
import { discardUpload, sendStoredFile, storeUpload } from '../shared/uploads';
import { notify } from '../shared/notify';

const MANAGE = 'quality.manage';
const MAX_PHOTOS = 10;

const POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'itp', select: 'itpNumber title activity' },
  { path: 'requestedBy', select: 'name email' },
  { path: 'inspector', select: 'name email' },
  { path: 'inspectedBy', select: 'name email' },
  { path: 'signedOffBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' },
  { path: 'ncr', select: 'ncrNumber status' },
  { path: 'photos.uploadedBy', select: 'name' }
];

const rfiUrl = (id: unknown) => `/dashboard/quality/inspections/${id}`;

const loadRfi = async (req: Request) => {
  const rfi = await InspectionRequest.findById(paramId(req));
  if (!rfi) throw notFound('Inspection request not found');
  await assertProjectAccess(req.user, rfi.project, MANAGE);
  return rfi;
};

const reply = async (res: Response, rfi: IInspectionRequest, status = 200) => {
  await rfi.populate(POPULATE);
  res.status(status).json({ success: true, data: rfi });
};

// ?project ?itp ?status ?result ?mine=inspector ?from ?to (requested day) ?q
export const listInspections = handle('load inspection requests', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = {
    ...(await projectFilter(req.user, MANAGE, queryString(req, 'project'))),
    ...dayRange(req, 'requestedFor')
  };
  const itp = optionalObjectId(queryString(req, 'itp'), 'itp');
  if (itp) filter.itp = new mongoose.Types.ObjectId(itp);
  const status = optionalOneOf(queryString(req, 'status'), INSPECTION_STATUSES, 'status');
  if (status) filter.status = status;
  const result = optionalOneOf(queryString(req, 'result'), INSPECTION_RESULTS, 'result');
  if (result) filter.result = result;
  if (queryString(req, 'mine') === 'inspector') filter.inspector = req.user._id;
  const q = queryString(req, 'q');
  if (q) {
    const pattern = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    filter.$or = [{ rfiNumber: pattern }, { location: pattern }, { chainage: pattern }, { 'checkpoint.name': pattern }];
  }
  const [data, total] = await Promise.all([
    InspectionRequest.find(filter)
      .populate([
        { path: 'project', select: 'name' },
        { path: 'itp', select: 'itpNumber title' },
        { path: 'inspector', select: 'name' },
        { path: 'requestedBy', select: 'name' }
      ])
      .sort({ requestedFor: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    InspectionRequest.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const getInspection = handle('load the inspection request', async (req: Request, res: Response) => {
  await reply(res, await loadRfi(req));
});

export const createInspection = handle('raise the inspection request', async (req: Request, res: Response) => {
  const body = req.body || {};
  const itp = await InspectionTestPlan.findById(objectId(body.itp, 'itp')).select('project status checkpoints').lean();
  if (!itp) throw badRequest('ITP not found');
  await assertProjectAccess(req.user, itp.project, MANAGE);
  if (itp.status !== 'active') throw badRequest('Inspections can only be requested against an active ITP');
  const checkpointId = objectId(body.checkpointId, 'checkpointId');
  const checkpoint = itp.checkpoints.find(c => String(c._id) === checkpointId);
  if (!checkpoint) throw badRequest('Checkpoint not found in this ITP');
  const inspector = optionalObjectId(body.inspector, 'inspector');
  if (inspector && !(await User.exists({ _id: inspector, status: 'active' }))) throw badRequest('Inspector must be an active user');

  const rfi = await InspectionRequest.create({
    rfiNumber: await generateDocumentNumber('RFI'),
    project: itp.project,
    itp: itp._id,
    checkpointId: checkpoint._id,
    checkpoint: { name: checkpoint.name, acceptanceCriteria: checkpoint.acceptanceCriteria, inspectionType: checkpoint.inspectionType },
    location: requiredText(body.location, 'location', 200),
    chainage: text(body.chainage, 'chainage', 100) || undefined,
    requestedFor: dateTime(body.requestedFor, 'requestedFor', true),
    requestedBy: req.user._id,
    inspector,
    notes: text(body.notes, 'notes', 1000) || undefined
  });
  logger.info('Inspection requested', { rfiId: String(rfi._id), userId: String(req.user._id) });
  if (inspector && inspector !== String(req.user._id)) {
    await notify([inspector], {
      type: 'info',
      title: `Inspection requested: ${rfi.rfiNumber}`,
      message: `${checkpoint.name} at ${rfi.location}${rfi.chainage ? ` (${rfi.chainage})` : ''}`,
      actionUrl: rfiUrl(rfi._id),
      metadata: { kind: 'inspection', id: String(rfi._id) }
    });
  }
  await reply(res, rfi, 201);
});

// The named inspector records the result; without one, any inspector with access. Quality approvers may always record.
export const recordInspectionResult = handle('record the inspection', async (req: Request, res: Response) => {
  const rfi = await loadRfi(req);
  if (rfi.status !== 'requested') throw conflict(`Inspection is already ${rfi.status.replace('_', ' ')}`);
  const me = String(req.user._id);
  if (rfi.inspector && String(rfi.inspector) !== me && !(await hasPermission(req.user, 'quality.approve'))) {
    throw forbidden('Only the named inspector can record this inspection');
  }
  const result = oneOf(req.body?.result, INSPECTION_RESULTS, 'result');
  const comments = text(req.body?.comments, 'comments', 2000);
  if (result !== 'approved' && !comments) throw badRequest('Comments are required unless the work is approved as is');
  rfi.result = result;
  rfi.comments = comments || undefined;
  rfi.status = 'inspected';
  rfi.inspectedBy = req.user._id as mongoose.Types.ObjectId;
  rfi.inspectedAt = new Date();
  if (!rfi.inspector) rfi.inspector = req.user._id as mongoose.Types.ObjectId;
  await rfi.save();
  if (String(rfi.requestedBy) !== me) {
    await notify([rfi.requestedBy], {
      type: result === 'rejected' ? 'error' : 'success',
      title: `Inspection ${result.replace(/_/g, ' ')}: ${rfi.rfiNumber}`,
      message: `${rfi.checkpoint.name}${comments ? ` - ${comments.slice(0, 160)}` : ''}`,
      actionUrl: rfiUrl(rfi._id),
      metadata: { kind: 'inspection', id: String(rfi._id) }
    });
  }
  await reply(res, rfi);
});

// Quality approval of a recorded inspection; not by the person who recorded it unless an administrator.
export const signOffInspection = handle('sign off the inspection', async (req: Request, res: Response) => {
  const rfi = await loadRfi(req);
  if (rfi.status !== 'inspected') throw conflict('Only an inspected request can be signed off');
  if (String(rfi.inspectedBy) === String(req.user._id) && !(await isAdmin(req.user))) {
    throw forbidden('An inspection is signed off by someone other than the inspector');
  }
  rfi.status = 'signed_off';
  rfi.signedOffBy = req.user._id as mongoose.Types.ObjectId;
  rfi.signedOffAt = new Date();
  await rfi.save();
  await reply(res, rfi);
});

export const cancelInspection = handle('cancel the inspection request', async (req: Request, res: Response) => {
  const rfi = await loadRfi(req);
  if (rfi.status !== 'requested') throw conflict('Only a pending request can be cancelled');
  if (String(rfi.requestedBy) !== String(req.user._id) && !(await hasPermission(req.user, MANAGE))) {
    throw forbidden('Only the requester or a quality manager can cancel this request');
  }
  rfi.status = 'cancelled';
  rfi.cancelledBy = req.user._id as mongoose.Types.ObjectId;
  rfi.cancelledAt = new Date();
  rfi.cancelReason = requiredText(req.body?.reason, 'reason', 500);
  await rfi.save();
  await reply(res, rfi);
});

export const uploadInspectionPhoto = handle('upload the photo', async (req: Request, res: Response) => {
  const rfi = await loadRfi(req);
  if (rfi.status === 'cancelled' || rfi.status === 'signed_off') throw conflict(`Inspection is ${rfi.status.replace('_', ' ')}`);
  if (rfi.photos.length >= MAX_PHOTOS) throw conflict(`An inspection can have at most ${MAX_PHOTOS} photos`);
  const photo = await storeUpload(req, 'quality', 'inspection', String(rfi._id), 'image');
  const updated = await InspectionRequest.findOneAndUpdate(
    { _id: rfi._id, status: { $in: ['requested', 'inspected'] }, [`photos.${MAX_PHOTOS - 1}`]: { $exists: false } },
    { $push: { photos: photo } },
    { new: true }
  );
  if (!updated) {
    await discardUpload(photo.path);
    throw conflict('The inspection changed; try again');
  }
  await reply(res, updated, 201);
});

export const getInspectionPhoto = handle('load the photo', async (req: Request, res: Response) => {
  const rfi = await InspectionRequest.findById(paramId(req)).select('project rfiNumber photos').lean();
  if (!rfi) throw notFound('Photo not found');
  await assertProjectAccess(req.user, rfi.project, MANAGE);
  const index = rfi.photos.findIndex(p => String(p._id) === req.params.photoId);
  sendStoredFile(res, rfi.photos[index], `${rfi.rfiNumber}-photo-${index + 1}`);
});

// One click from a rejected inspection: an NCR prefilled from the checkpoint, comments and photos.
export const raiseNcrFromInspection = handle('raise the NCR', async (req: Request, res: Response) => {
  const rfi = await loadRfi(req);
  if (rfi.result !== 'rejected') throw conflict('Only a rejected inspection raises an NCR');
  if (rfi.ncr) throw conflict('An NCR is already raised for this inspection');
  const severity = optionalOneOf(req.body?.severity, NCR_SEVERITIES, 'severity') ?? 'major';
  const ncr = await createNcrRecord(
    {
      project: rfi.project,
      source: 'inspection',
      sourceId: rfi._id as mongoose.Types.ObjectId,
      title: `Rejected inspection ${rfi.rfiNumber}: ${rfi.checkpoint.name}`.slice(0, 200),
      description: [
        `Acceptance criteria: ${rfi.checkpoint.acceptanceCriteria}`,
        rfi.comments ? `Inspector's comments: ${rfi.comments}` : ''
      ].filter(Boolean).join('\n').slice(0, 4000),
      location: [rfi.location, rfi.chainage].filter(Boolean).join(', ').slice(0, 200),
      severity,
      photos: rfi.photos.map(p => ({ ...(p as any).toObject(), _id: new mongoose.Types.ObjectId() }))
    },
    req.user._id as mongoose.Types.ObjectId
  );
  const linked = await InspectionRequest.findOneAndUpdate({ _id: rfi._id, ncr: { $exists: false } }, { $set: { ncr: ncr._id } }, { new: true });
  if (!linked) {
    await ncr.deleteOne();
    throw conflict('An NCR is already raised for this inspection');
  }
  res.status(201).json({ success: true, data: { _id: ncr._id, ncrNumber: ncr.ncrNumber } });
});
