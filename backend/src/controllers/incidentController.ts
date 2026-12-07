import { Request, Response } from 'express';
import SafetyIncident, {
  IIncidentLocation,
  INCIDENT_CATEGORIES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES
} from '../models/SafetyIncident';
import { discardUpload, sendStoredFile, storeUpload } from '../modules/quality/shared/uploads';
import { HttpError } from '../modules/quality/shared/http';
import {
  isApprover,
  isManagement,
  loadViewer,
  managementUserIds,
  notifyUsers,
  reviewerUserIdsFor,
  scopeFor,
  scopeUserIds
} from '../services/hierarchyService';
import { logger } from '../utils/logger';

const PAGE_SIZE = 30;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const REQUEST_ID = /^[A-Za-z0-9_-]{16,64}$/;
// Photos the reporter attaches from the field app; the safety team may add more from the web.
const MAX_REPORTER_PHOTOS = 3;
const MAX_PHOTOS = 20;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const POPULATE = [
  { path: 'reportedBy', select: 'name email' },
  { path: 'project', select: 'name' },
  { path: 'acknowledgedBy', select: 'name' },
  { path: 'resolvedBy', select: 'name' }
];

const pageOf = (req: Request) => Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);

const parseLocation = (raw: unknown): IIncidentLocation | undefined | null => {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== 'object') return null;
  const { lat, lng, accuracy, address } = raw as Record<string, unknown>;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) return null;
  if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) return null;
  if (accuracy !== undefined && (typeof accuracy !== 'number' || accuracy < 0)) return null;
  if (address !== undefined && typeof address !== 'string') return null;
  return {
    lat,
    lng,
    accuracy: typeof accuracy === 'number' ? accuracy : undefined,
    address: typeof address === 'string' ? address.trim().slice(0, 300) || undefined : undefined
  };
};

/** Incidents the viewer reviews: reported by people in their scope, never their own. */
const reviewableFilter = async (viewer: Awaited<ReturnType<typeof loadViewer>>) => {
  const users = await scopeUserIds(await scopeFor(viewer));
  return { reportedBy: users === 'all' ? { $ne: viewer.userId } : { $in: users.filter(u => u !== viewer.userId) } };
};

// A repeat with the same Idempotency-Key returns the incident the first attempt created (200).
export const reportIncident = async (req: Request, res: Response) => {
  try {
    const requestId = req.get('Idempotency-Key') ?? req.body.clientRequestId;
    if (requestId !== undefined && (typeof requestId !== 'string' || !REQUEST_ID.test(requestId))) {
      return res.status(400).json({ success: false, message: 'Idempotency-Key must be 16-64 letters, digits, dashes or underscores' });
    }
    const replay = async () => {
      const earlier = requestId
        ? await SafetyIncident.findOne({ reportedBy: req.user._id, clientRequestId: requestId }).populate(POPULATE)
        : null;
      if (earlier) res.json({ success: true, data: earlier });
      return !!earlier;
    };
    if (await replay()) return;

    const { category, severity, description, occurredAt, project } = req.body;
    if (!INCIDENT_CATEGORIES.includes(category)) {
      return res.status(400).json({ success: false, message: `category must be one of ${INCIDENT_CATEGORIES.join(', ')}` });
    }
    if (!INCIDENT_SEVERITIES.includes(severity)) {
      return res.status(400).json({ success: false, message: `severity must be one of ${INCIDENT_SEVERITIES.join(', ')}` });
    }
    if (typeof description !== 'string' || description.trim().length < 5) {
      return res.status(400).json({ success: false, message: 'Describe what happened (at least 5 characters)' });
    }
    const when = occurredAt ? new Date(occurredAt) : new Date();
    const now = Date.now();
    if (isNaN(when.getTime()) || when.getTime() > now + CLOCK_SKEW_MS || when.getTime() < now - MAX_AGE_MS) {
      return res.status(400).json({ success: false, message: 'occurredAt must be within the last 30 days' });
    }
    const location = parseLocation(req.body.location);
    if (location === null) {
      return res.status(400).json({ success: false, message: 'Invalid location' });
    }
    if (project !== undefined && project !== null && project !== '' && (typeof project !== 'string' || !OBJECT_ID.test(project))) {
      return res.status(400).json({ success: false, message: 'Invalid project id' });
    }

    let incident;
    try {
      incident = await SafetyIncident.create({
        reportedBy: req.user._id,
        project: project || undefined,
        category,
        severity,
        description: description.trim().slice(0, 2000),
        occurredAt: new Date(Math.min(when.getTime(), now)),
        location,
        clientRequestId: requestId
      });
    } catch (error: any) {
      // A concurrent copy of this request got there first.
      if (error?.code === 11000 && error?.keyPattern?.clientRequestId && (await replay())) return;
      throw error;
    }
    await incident.populate(POPULATE);

    // Escalate to the reporter's leader and management; serious ones are urgent.
    const viewer = await loadViewer(String(req.user._id));
    const recipients = new Set(await managementUserIds());
    if (viewer.employee) (await reviewerUserIdsFor(String(viewer.employee._id))).forEach(id => recipients.add(id));
    recipients.delete(String(req.user._id));
    const serious = severity === 'high' || severity === 'critical';
    await notifyUsers(recipients, {
      type: serious ? 'error' : 'warning',
      priority: serious ? 'urgent' : 'medium',
      title: `${severity.toUpperCase()} safety report: ${category.replace('_', ' ')}`,
      message: `${(incident.reportedBy as any)?.name ?? 'Site'}: ${incident.description.slice(0, 200)}`,
      metadata: { kind: 'incident', id: String(incident._id) }
    });

    res.status(201).json({ success: true, data: incident });
  } catch (error) {
    logger.error('Error reporting incident', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error reporting incident' });
  }
};

export const getMyIncidents = async (req: Request, res: Response) => {
  try {
    const page = pageOf(req);
    const filter = { reportedBy: req.user._id };
    const [incidents, total] = await Promise.all([
      SafetyIncident.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      SafetyIncident.countDocuments(filter)
    ]);
    res.json({ success: true, data: incidents, pagination: { page, limit: PAGE_SIZE, total } });
  } catch (error) {
    logger.error('Error fetching own incidents', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching incidents' });
  }
};

// Field-app tabs: 'active' (default) is everything not yet resolved; 'resolved' includes incidents the
// safety team has since closed. Any single status may also be asked for.
const REVIEW_STATUS_FILTERS = new Map<string, unknown>([
  ['active', { $in: ['open', 'acknowledged', 'investigating'] }],
  ['resolved', { $in: ['resolved', 'closed'] }]
]);

// ?status=active (open + acknowledged + investigating, default) | resolved (resolved + closed) | open | acknowledged | investigating | closed
export const getIncidentsForReview = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    if (!(await isApprover(viewer))) {
      return res.status(403).json({ success: false, message: 'Reviewer access required' });
    }
    const status = typeof req.query.status === 'string' ? req.query.status : 'active';
    if (!REVIEW_STATUS_FILTERS.has(status) && !INCIDENT_STATUSES.includes(status as any)) {
      return res.status(400).json({ success: false, message: 'Invalid status' });
    }
    const filter = {
      ...(await reviewableFilter(viewer)),
      status: REVIEW_STATUS_FILTERS.get(status) ?? status
    };
    const page = pageOf(req);
    const [incidents, total] = await Promise.all([
      SafetyIncident.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      SafetyIncident.countDocuments(filter)
    ]);
    res.json({ success: true, data: incidents, pagination: { page, limit: PAGE_SIZE, total } });
  } catch (error) {
    logger.error('Error fetching incidents for review', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching incidents' });
  }
};

// open -> acknowledged -> resolved, by the reporter's leader or management (never the reporter).
// An incident under investigation may also be resolved here; closing belongs to the safety team.
export const updateIncidentStatus = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    if (!(await isApprover(viewer))) {
      return res.status(403).json({ success: false, message: 'Reviewer access required' });
    }
    const { status, note } = req.body;
    if (status !== 'acknowledged' && status !== 'resolved') {
      return res.status(400).json({ success: false, message: "status must be 'acknowledged' or 'resolved'" });
    }
    const incident = OBJECT_ID.test(req.params.id) ? await SafetyIncident.findById(req.params.id) : null;
    const reporter = incident ? String(incident.reportedBy) : '';
    const users = incident ? await scopeUserIds(await scopeFor(viewer)) : [];
    if (!incident || (users !== 'all' && !users.includes(reporter) && !isManagement(viewer))) {
      return res.status(404).json({ success: false, message: 'Incident not found' });
    }
    if (reporter === viewer.userId) {
      return res.status(403).json({ success: false, message: 'Your own report is reviewed by your leader or management' });
    }
    if (incident.status === 'resolved' || incident.status === 'closed' || (status === 'acknowledged' && incident.status !== 'open')) {
      return res.status(400).json({ success: false, message: `Incident is already ${incident.status}` });
    }

    if (status === 'acknowledged') {
      incident.status = 'acknowledged';
      incident.set('acknowledgedBy', viewer.userId);
      incident.acknowledgedAt = new Date();
    } else {
      incident.status = 'resolved';
      incident.set('resolvedBy', viewer.userId);
      incident.resolvedAt = new Date();
      if (typeof note === 'string' && note.trim()) incident.resolutionNote = note.trim().slice(0, 1000);
    }
    await incident.save();
    await incident.populate(POPULATE);

    await notifyUsers([reporter], {
      type: status === 'resolved' ? 'success' : 'info',
      title: `Safety report ${status}`,
      message: `${incident.description.slice(0, 160)}${incident.resolutionNote ? ` - ${incident.resolutionNote}` : ''}`,
      metadata: { kind: 'incident', id: String(incident._id) }
    });

    res.json({ success: true, data: incident });
  } catch (error) {
    logger.error('Error updating incident', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error updating incident' });
  }
};

/** Reporter's own incident, or a 404 so other people's ids are not confirmed. */
const ownIncident = async (req: Request) => {
  const incident = OBJECT_ID.test(req.params.id) ? await SafetyIncident.findById(req.params.id) : null;
  return incident && String(incident.reportedBy) === String(req.user._id) ? incident : null;
};

// Photo (multipart field 'file') the reporter attaches after reporting, possibly later from the
// phone's offline queue. An Idempotency-Key header makes a repeated upload a no-op.
export const uploadMyIncidentPhoto = async (req: Request, res: Response) => {
  try {
    const raw = req.get('Idempotency-Key');
    if (raw !== undefined && !REQUEST_ID.test(raw)) {
      return res.status(400).json({ success: false, message: 'Idempotency-Key must be 16-64 letters, digits, dashes or underscores' });
    }
    const incident = await ownIncident(req);
    if (!incident) return res.status(404).json({ success: false, message: 'Incident not found' });
    await incident.populate(POPULATE);
    if (raw && incident.photos.some(p => p.clientRequestId === raw)) {
      return res.json({ success: true, message: 'Photo already uploaded', data: incident });
    }
    if (incident.status === 'closed') {
      return res.status(409).json({ success: false, message: 'Incident is closed' });
    }
    const mine = incident.photos.filter(p => String(p.uploadedBy) === String(req.user._id)).length;
    if (mine >= MAX_REPORTER_PHOTOS || incident.photos.length >= MAX_PHOTOS) {
      return res.status(409).json({ success: false, message: `Up to ${MAX_REPORTER_PHOTOS} photos can be attached to a report` });
    }

    const photo = await storeUpload(req, 'safety', 'incident', String(incident._id), 'image');
    const updated = await SafetyIncident.findOneAndUpdate(
      {
        _id: incident._id,
        status: { $ne: 'closed' },
        [`photos.${MAX_PHOTOS - 1}`]: { $exists: false },
        ...(raw ? { 'photos.clientRequestId': { $ne: raw } } : {})
      },
      { $push: { photos: { ...photo, clientRequestId: raw } } },
      { new: true }
    ).populate(POPULATE);
    if (!updated) {
      // A concurrent copy of this upload got there first, or the incident changed meanwhile.
      await discardUpload(photo.path);
      const current = await SafetyIncident.findById(incident._id).populate(POPULATE);
      return res.json({ success: true, message: 'Photo already uploaded', data: current });
    }
    logger.info('Incident photo stored', { incidentId: String(incident._id), bytes: photo.size });
    res.status(201).json({ success: true, data: updated });
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).json({ success: false, message: error.message });
    logger.error('Error uploading incident photo', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error uploading photo' });
  }
};

// A photo of an incident the caller reported, or of one reported by someone in their review scope.
export const getIncidentPhoto = async (req: Request, res: Response) => {
  try {
    const incident = OBJECT_ID.test(req.params.id)
      ? await SafetyIncident.findById(req.params.id).select('reportedBy photos').lean()
      : null;
    let allowed = !!incident && String(incident.reportedBy) === String(req.user._id);
    if (incident && !allowed) {
      const viewer = await loadViewer(String(req.user._id));
      if (await isApprover(viewer)) {
        const users = await scopeUserIds(await scopeFor(viewer));
        allowed = users === 'all' || users.includes(String(incident.reportedBy)) || isManagement(viewer);
      }
    }
    if (!incident || !allowed) return res.status(404).json({ success: false, message: 'Photo not found' });
    const index = incident.photos.findIndex(p => String(p._id) === req.params.photoId);
    sendStoredFile(res, incident.photos[index], `incident-${incident._id}-photo-${index + 1}`);
  } catch (error) {
    if (error instanceof HttpError) return res.status(error.status).json({ success: false, message: error.message });
    logger.error('Error reading incident photo', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error reading photo' });
  }
};
