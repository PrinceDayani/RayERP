import { Request, Response } from 'express';
import mongoose from 'mongoose';
import DailyReport, {
  CLOCK_TIME,
  HINDRANCE_CAUSES,
  IBlocker,
  MANPOWER_TRADES,
  MAX_REPORT_PHOTOS,
  minutesOfDay,
  WEATHER_CONDITIONS
} from '../models/DailyReport';
import BOQ from '../models/BOQ';
import Project from '../models/Project';
import ReportingSchedule, { IReportTemplate } from '../models/ReportingSchedule';
import { getAccessibleProjectIdsForUser } from '../middleware/projectAccess.middleware';
import { hasProjectAccess } from '../modules/projects/permissions/permissionController';
import {
  badRequest,
  conflict,
  dateTime,
  forbidden,
  handle,
  HttpError,
  isObjectId,
  list,
  notFound,
  num,
  oneOf,
  optionalObjectId,
  paramId,
  requiredText,
  text
} from '../modules/quality/shared/http';
import { discardUpload, sendStoredFile, storeUpload } from '../modules/quality/shared/uploads';
import { logger } from '../utils/logger';
import { isAdmin } from '../utils/effectivePermissions';

const REQUEST_ID = /^[A-Za-z0-9_-]{16,64}$/;
const ACTIVITY_CATEGORIES = ['construction', 'procurement', 'design', 'inspection', 'administrative', 'other'] as const;
const BLOCKER_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
const REPORT_TYPES = ['daily', 'weekly', 'milestone'] as const;
// Reporters file drafts or submissions; acknowledging is the manager's action.
const REPORTER_STATUSES = ['draft', 'submitted'] as const;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const PHOTO_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

/** Retry key the field app sends with a create (Idempotency-Key header, or clientRequestId in the body). */
const requestIdOf = (req: Request): string | undefined => {
  const raw = req.get('Idempotency-Key') ?? req.body?.clientRequestId;
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (typeof raw !== 'string' || !REQUEST_ID.test(raw)) {
    throw badRequest('Idempotency-Key must be 16-64 letters, digits, dashes or underscores');
  }
  return raw;
};

const isDuplicateKey = (error: any, field: string) => error?.code === 11000 && !!error?.keyPattern?.[field];

const record = (value: unknown, field: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw badRequest(`${field} must be an object`);
  return value as Record<string, unknown>;
};

const clockTime = (value: unknown, field: string, required = false): string | undefined => {
  const time = text(value, field, 5, required);
  if (!time) return undefined;
  if (!CLOCK_TIME.test(time)) throw badRequest(`${field} must be a time like 09:30`);
  return time;
};

const parseActivities = async (raw: unknown, projectId: string) => {
  const boqIds = new Set<string>();
  const activities = list(raw, 'activities', 50).map((entry, i) => {
    const at = `Work item ${i + 1}`;
    const a = record(entry, at);
    const activity: Record<string, unknown> = {
      description: requiredText(a.description, `${at}: description`, 1000),
      category: a.category === undefined ? 'other' : oneOf(a.category, ACTIVITY_CATEGORIES, `${at}: category`),
      hoursSpent: num(a.hoursSpent, `${at}: hours`, { min: 0, max: 24, required: true })
    };
    if (isObjectId(a._id)) activity._id = a._id;
    const quantityCompleted = text(a.quantityCompleted, `${at}: quantity`, 200);
    if (quantityCompleted) activity.quantityCompleted = quantityCompleted;
    if (a.attachments !== undefined) {
      activity.attachments = list(a.attachments, `${at}: attachments`, 20).map(s => requiredText(s, `${at}: attachment`, 500));
    }
    const boqId = optionalObjectId(a.boqId, `${at}: boqId`);
    const boqItemId = optionalObjectId(a.boqItemId, `${at}: boqItemId`);
    if (!!boqId !== !!boqItemId) throw badRequest(`${at}: a BOQ link needs both boqId and boqItemId`);
    const quantityDone = num(a.quantityDone, `${at}: quantity done`, { min: 0, max: 1e9 });
    if (quantityDone !== undefined && !boqId) throw badRequest(`${at}: quantity done needs a BOQ item`);
    if (boqId) {
      boqIds.add(boqId);
      Object.assign(activity, { boqId, boqItemId, quantityDone });
      const unit = text(a.unit, `${at}: unit`, 20);
      if (unit) activity.unit = unit;
    }
    return activity;
  });
  if (boqIds.size === 0) return activities;

  // A BOQ link must point at an item of this project's BOQ; the item's unit fills a missing one.
  const boqs = await BOQ.find({ _id: { $in: [...boqIds] }, project: projectId }).select('items._id items.unit').lean();
  const units = new Map<string, string>();
  for (const boq of boqs) for (const item of boq.items as any[]) units.set(`${boq._id}:${item._id}`, item.unit);
  activities.forEach((activity, i) => {
    if (!activity.boqId) return;
    const unit = units.get(`${activity.boqId}:${activity.boqItemId}`);
    if (unit === undefined) throw badRequest(`Work item ${i + 1}: BOQ item not found on this project`);
    if (!activity.unit) activity.unit = unit;
  });
  return activities;
};

// Resolution belongs to the resolve endpoint: an edited blocker keeps its resolved state, a new one starts open.
const parseBlockers = (raw: unknown, existing: IBlocker[] = []) =>
  list(raw, 'blockers', 30).map((entry, i) => {
    const b = record(entry, `Blocker ${i + 1}`);
    const blocker: Record<string, unknown> = {
      description: requiredText(b.description, `Blocker ${i + 1}: description`, 1000),
      severity: b.severity === undefined ? 'medium' : oneOf(b.severity, BLOCKER_SEVERITIES, `Blocker ${i + 1}: severity`)
    };
    const previous = isObjectId(b._id) ? existing.find(e => String((e as any)._id) === b._id) : undefined;
    if (previous) {
      Object.assign(blocker, {
        _id: (previous as any)._id,
        isResolved: previous.isResolved,
        resolvedAt: previous.resolvedAt,
        resolvedBy: previous.resolvedBy
      });
    }
    return blocker;
  });

const parseMaterialRows = (raw: unknown, field: string) =>
  list(raw, field, 50).map((entry, i) => {
    const m = record(entry, `${field} ${i + 1}`);
    return {
      item: requiredText(m.item, `${field} ${i + 1}: item`, 120),
      quantity: num(m.quantity, `${field} ${i + 1}: quantity`, { min: 0, max: 1e9, required: true }),
      unit: requiredText(m.unit, `${field} ${i + 1}: unit`, 20)
    };
  });

/**
 * Whitelisted, validated report fields from a create or update body. Only fields present in the
 * body are returned, so an update leaves the others alone and older app builds keep working.
 */
const parseReportFields = async (body: any, projectId: string, existingBlockers?: IBlocker[]) => {
  const fields: Record<string, unknown> = {};
  const has = (key: string) => body[key] !== undefined;

  if (has('activities')) fields.activities = await parseActivities(body.activities, projectId);
  if (has('blockers')) fields.blockers = parseBlockers(body.blockers, existingBlockers);
  if (has('nextSteps')) {
    fields.nextSteps = list(body.nextSteps, 'nextSteps', 30)
      .map((s, i) => text(s, `Next step ${i + 1}`, 500))
      .filter(Boolean);
  }
  if (has('notes')) fields.notes = text(body.notes, 'notes', 2000) || undefined;
  if (has('reportType')) fields.reportType = oneOf(body.reportType, REPORT_TYPES, 'reportType');
  if (has('status')) fields.status = oneOf(body.status, REPORTER_STATUSES, 'status');
  if (has('financials')) {
    if (body.financials === null) {
      fields.financials = undefined;
    } else {
      const f = record(body.financials, 'financials');
      fields.financials = {
        paymentsProcessed: num(f.paymentsProcessed, 'financials.paymentsProcessed', { min: 0, max: 1e12 }) ?? 0,
        invoicesReceived: num(f.invoicesReceived, 'financials.invoicesReceived', { min: 0, max: 1e12 }) ?? 0,
        vendor: text(f.vendor, 'financials.vendor', 120) || undefined,
        paymentReference: text(f.paymentReference, 'financials.paymentReference', 120) || undefined
      };
    }
  }

  // Site diary
  if (has('weather')) {
    if (body.weather === null) {
      fields.weather = undefined;
    } else {
      const w = record(body.weather, 'weather');
      fields.weather = {
        condition: oneOf(w.condition, WEATHER_CONDITIONS, 'weather.condition'),
        remarks: text(w.remarks, 'weather.remarks', 300) || undefined
      };
    }
  }
  if (has('siteConditions')) fields.siteConditions = text(body.siteConditions, 'siteConditions', 1000) || undefined;
  if (has('manpower')) {
    fields.manpower = list(body.manpower, 'manpower', 30).map((entry, i) => {
      const m = record(entry, `Manpower ${i + 1}`);
      return {
        trade: oneOf(m.trade, MANPOWER_TRADES, `Manpower ${i + 1}: trade`),
        ownCount: num(m.ownCount, `Manpower ${i + 1}: own count`, { min: 0, max: 10000, integer: true }) ?? 0,
        subcontractorCount:
          num(m.subcontractorCount, `Manpower ${i + 1}: subcontractor count`, { min: 0, max: 10000, integer: true }) ?? 0,
        subcontractor: optionalObjectId(m.subcontractor, `Manpower ${i + 1}: subcontractor`)
      };
    });
  }
  if (has('equipmentOnSite')) {
    fields.equipmentOnSite = list(body.equipmentOnSite, 'equipmentOnSite', 50).map((entry, i) => {
      const e = record(entry, `Equipment ${i + 1}`);
      const equipmentId = optionalObjectId(e.equipmentId, `Equipment ${i + 1}: equipmentId`);
      const name = text(e.name, `Equipment ${i + 1}: name`, 120, !equipmentId) || undefined;
      const workingHours = num(e.workingHours, `Equipment ${i + 1}: working hours`, { min: 0, max: 24 }) ?? 0;
      const idleHours = num(e.idleHours, `Equipment ${i + 1}: idle hours`, { min: 0, max: 24 }) ?? 0;
      if (workingHours + idleHours > 24) throw badRequest(`Equipment ${i + 1}: working and idle hours add up to more than 24`);
      return { name, equipmentId, workingHours, idleHours };
    });
  }
  if (has('materialsReceived')) fields.materialsReceived = parseMaterialRows(body.materialsReceived, 'materialsReceived');
  if (has('materialsConsumed')) fields.materialsConsumed = parseMaterialRows(body.materialsConsumed, 'materialsConsumed');
  if (has('hindrances')) {
    fields.hindrances = list(body.hindrances, 'hindrances', 20).map((entry, i) => {
      const h = record(entry, `Hindrance ${i + 1}`);
      const fromTime = clockTime(h.fromTime, `Hindrance ${i + 1}: from`, true) as string;
      const toTime = clockTime(h.toTime, `Hindrance ${i + 1}: to`, true) as string;
      if (minutesOfDay(toTime) <= minutesOfDay(fromTime)) throw badRequest(`Hindrance ${i + 1}: "to" must be after "from"`);
      return {
        description: requiredText(h.description, `Hindrance ${i + 1}: description`, 500),
        fromTime,
        toTime,
        cause: oneOf(h.cause, HINDRANCE_CAUSES, `Hindrance ${i + 1}: cause`)
      };
    });
  }
  if (has('visitorLog')) {
    fields.visitorLog = list(body.visitorLog, 'visitorLog', 30).map((entry, i) => {
      const v = record(entry, `Visitor ${i + 1}`);
      return {
        name: requiredText(v.name, `Visitor ${i + 1}: name`, 120),
        organization: text(v.organization, `Visitor ${i + 1}: organization`, 120) || undefined,
        purpose: text(v.purpose, `Visitor ${i + 1}: purpose`, 300) || undefined,
        timeIn: clockTime(v.timeIn, `Visitor ${i + 1}: time in`),
        timeOut: clockTime(v.timeOut, `Visitor ${i + 1}: time out`)
      };
    });
  }
  if (has('safetyObservations')) {
    fields.safetyObservations = text(body.safetyObservations, 'safetyObservations', 2000) || undefined;
  }
  return fields;
};

/** Mongoose validation and cast failures are the client's input, not a server fault. */
const sendReportError = (res: Response, label: string, error: any) => {
  if (error instanceof HttpError) return res.status(error.status).json({ success: false, message: error.message });
  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    return res.status(400).json({ success: false, message: error.message });
  }
  logger.error(label, { message: error?.message });
  return res.status(500).json({ success: false, message: error?.message });
};

// Validate a report payload against the project's report template (if one exists).
// Returns the templateVersion to snapshot, the normalized customFieldValues, or an error message.
const validateReportAgainstTemplate = async (
  projectId: string,
  body: any
): Promise<{
  templateVersion?: number;
  customFieldValues?: Map<string, any>;
  error?: string;
}> => {
  const schedule = await ReportingSchedule.findOne({ project: projectId }).select('template').lean();
  const template = schedule?.template as IReportTemplate | undefined;

  if (!template || (!template.customFields?.length && !template.requiredActivityCategories?.length
    && !template.requireBlockers && !template.requireNextSteps && !template.requireFinancials)) {
    // No template, or template has no constraints — allow freeform.
    return {};
  }

  const activities = Array.isArray(body.activities) ? body.activities : [];
  const blockers = Array.isArray(body.blockers) ? body.blockers : [];
  const nextSteps = Array.isArray(body.nextSteps) ? body.nextSteps.filter((s: any) => String(s).trim()) : [];
  const financials = body.financials;

  if (template.requireBlockers && blockers.length === 0) {
    return { error: 'Template requires at least one blocker entry' };
  }
  if (template.requireNextSteps && nextSteps.length === 0) {
    return { error: 'Template requires at least one next step' };
  }
  if (template.requireFinancials && (!financials ||
    (!financials.paymentsProcessed && !financials.invoicesReceived))) {
    return { error: 'Template requires financial activity to be reported' };
  }

  if (template.requiredActivityCategories?.length) {
    const present = new Set(activities.map((a: any) => a.category).filter(Boolean));
    const missing = template.requiredActivityCategories.filter(c => !present.has(c));
    if (missing.length > 0) {
      return { error: `Template requires activities in these categories: ${missing.join(', ')}` };
    }
  }

  const incomingValues = (body.customFieldValues && typeof body.customFieldValues === 'object')
    ? body.customFieldValues
    : {};

  const normalized = new Map<string, any>();
  for (const field of template.customFields || []) {
    const raw = incomingValues[field.key];
    const isEmpty = raw === undefined || raw === null || raw === '';

    if (field.required && isEmpty) {
      return { error: `Field "${field.label}" is required` };
    }
    if (isEmpty) continue;

    switch (field.type) {
      case 'text':
      case 'photo':
        normalized.set(field.key, String(raw));
        break;
      case 'number': {
        const n = Number(raw);
        if (!Number.isFinite(n)) {
          return { error: `Field "${field.label}" must be a number` };
        }
        normalized.set(field.key, n);
        break;
      }
      case 'select': {
        const v = String(raw);
        if (!field.options || !field.options.includes(v)) {
          return { error: `Field "${field.label}" must be one of: ${(field.options || []).join(', ')}` };
        }
        normalized.set(field.key, v);
        break;
      }
      case 'date': {
        const d = new Date(String(raw));
        if (isNaN(d.getTime())) {
          return { error: `Field "${field.label}" must be a valid date` };
        }
        normalized.set(field.key, d.toISOString());
        break;
      }
    }
  }

  return {
    templateVersion: template.version || 0,
    customFieldValues: normalized
  };
};

const loadPopulatedReport = (id: unknown) =>
  DailyReport.findById(id).populate('reportedBy', 'name email').populate('project', 'name');

// The report an earlier attempt with this Idempotency-Key created, if any.
const replayedReport = async (res: Response, userId: unknown, projectId: string, requestId: string) => {
  const earlier = await DailyReport.findOne({ reportedBy: userId, clientRequestId: requestId }).select('project').lean();
  if (!earlier) return false;
  if (String(earlier.project) !== projectId) throw conflict('This Idempotency-Key was already used for another report');
  res.json({ success: true, data: await loadPopulatedReport(earlier._id) });
  return true;
};

// Create/Submit a daily report. A repeat with the same Idempotency-Key returns the report the first
// attempt created (200) instead of the duplicate-date refusal.
export const createDailyReport = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const projectId = paramId(req, 'projectId');
    const requestId = requestIdOf(req);
    if (requestId && (await replayedReport(res, user._id, projectId, requestId))) return;

    const project = await Project.findById(projectId).select('_id').lean();
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }
    if (!(await hasProjectAccess(user._id, projectId))) {
      throw forbidden('You are not on this project');
    }

    const reportDate = new Date(req.body.reportDate);
    if (!req.body.reportDate || isNaN(reportDate.getTime())) throw badRequest('reportDate must be a date');

    // Duplicate check (same user, same project, same day)
    const startOfDay = new Date(reportDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(reportDate);
    endOfDay.setHours(23, 59, 59, 999);

    const existingReport = await DailyReport.findOne({
      reportedBy: user._id,
      project: projectId,
      reportDate: { $gte: startOfDay, $lte: endOfDay }
    }).select('_id').lean();

    if (existingReport) {
      return res.status(409).json({
        success: false,
        message: 'A report already exists for this date. Use update instead.',
        existingReportId: existingReport._id
      });
    }

    const fields = await parseReportFields(req.body, projectId);
    const templateCheck = await validateReportAgainstTemplate(projectId, {
      ...fields,
      customFieldValues: req.body.customFieldValues
    });
    if (templateCheck.error) {
      return res.status(400).json({ success: false, message: templateCheck.error });
    }

    const report = new DailyReport({
      reportType: 'daily',
      status: 'submitted',
      ...fields,
      reportedBy: user._id,
      project: projectId,
      reportDate,
      clientRequestId: requestId,
      customFieldValues: templateCheck.customFieldValues,
      templateVersion: templateCheck.templateVersion
    });

    try {
      await report.save();
    } catch (error: any) {
      // A concurrent copy of this request got there first.
      if (requestId && isDuplicateKey(error, 'clientRequestId') && (await replayedReport(res, user._id, projectId, requestId))) return;
      throw error;
    }

    res.status(201).json({ success: true, data: await loadPopulatedReport(report._id) });
  } catch (error: any) {
    sendReportError(res, 'Create daily report error', error);
  }
};

// The project's report template, so the field app can render its custom fields and requirements.
export const getReportTemplate = handle('load the report template', async (req: Request, res: Response) => {
  const projectId = paramId(req, 'projectId');
  if (!(await hasProjectAccess(req.user._id, projectId))) throw forbidden('You are not on this project');
  const schedule = await ReportingSchedule.findOne({ project: projectId }).select('template').lean();
  const template = schedule?.template;
  res.json({
    success: true,
    data: template
      ? {
          version: template.version || 0,
          customFields: (template.customFields || []).map(f => ({
            key: f.key,
            label: f.label,
            type: f.type,
            options: f.options || [],
            required: !!f.required,
            helpText: f.helpText
          })),
          requiredActivityCategories: template.requiredActivityCategories || [],
          requireBlockers: !!template.requireBlockers,
          requireNextSteps: !!template.requireNextSteps,
          requireFinancials: !!template.requireFinancials
        }
      : null
  });
});

const photoField = (req: Request, name: string): unknown => req.body?.[name] ?? req.query[name];

// When and where the phone took the photo, sent as multipart fields or query parameters.
const photoMetadata = (req: Request) => {
  const takenAt = dateTime(photoField(req, 'takenAt'), 'takenAt');
  const now = Date.now();
  if (takenAt && (takenAt.getTime() > now + CLOCK_SKEW_MS || takenAt.getTime() < now - PHOTO_MAX_AGE_MS)) {
    throw badRequest('takenAt must be within the last 30 days');
  }
  const lat = num(photoField(req, 'lat'), 'lat', { min: -90, max: 90 });
  const lng = num(photoField(req, 'lng'), 'lng', { min: -180, max: 180 });
  if ((lat === undefined) !== (lng === undefined)) throw badRequest('lat and lng go together');
  const accuracy = num(photoField(req, 'accuracy'), 'accuracy', { min: 0, max: 100000 });
  return { takenAt, lat, lng, accuracy: lat === undefined ? undefined : accuracy };
};

// Stamped site photo (multipart field 'file', JPEG/PNG/WebP up to 5 MB) for the caller's own report,
// at most MAX_REPORT_PHOTOS per report. An Idempotency-Key makes a repeated upload a no-op.
export const uploadReportPhoto = handle('upload the report photo', async (req: Request, res: Response) => {
  const projectId = paramId(req, 'projectId');
  const reportId = paramId(req, 'reportId');
  const requestId = req.get('Idempotency-Key');
  if (requestId !== undefined && !REQUEST_ID.test(requestId)) {
    throw badRequest('Idempotency-Key must be 16-64 letters, digits, dashes or underscores');
  }

  const owner = { _id: reportId, project: projectId, reportedBy: req.user._id };
  const report = await DailyReport.findOne(owner).select('photos').lean();
  if (!report) throw notFound('Report not found');
  const earlier = requestId ? report.photos.find(p => p.requestId === requestId) : undefined;
  if (earlier) return res.json({ success: true, message: 'Photo already uploaded', data: earlier });
  if (report.photos.length >= MAX_REPORT_PHOTOS) throw conflict(`A report can hold at most ${MAX_REPORT_PHOTOS} photos`);
  if (req.file && req.file.size > MAX_PHOTO_BYTES) throw new HttpError(413, 'Photo must be 5 MB or smaller');
  const metadata = photoMetadata(req);

  const stored = await storeUpload(req, 'daily-reports', 'photos', reportId, 'image');
  const photo = {
    _id: stored._id,
    path: stored.path,
    mimeType: stored.mimeType,
    size: stored.size,
    ...metadata,
    uploadedBy: req.user._id,
    uploadedAt: stored.uploadedAt,
    requestId
  };
  const updated = await DailyReport.findOneAndUpdate(
    {
      ...owner,
      [`photos.${MAX_REPORT_PHOTOS - 1}`]: { $exists: false },
      ...(requestId ? { 'photos.requestId': { $ne: requestId } } : {})
    },
    { $push: { photos: photo } },
    { new: true }
  ).select('_id');
  if (!updated) {
    // A concurrent copy of this upload got there first, or the report filled up meanwhile.
    await discardUpload(stored.path);
    const current = await DailyReport.findById(reportId).select('photos').lean();
    const same = requestId ? current?.photos.find(p => p.requestId === requestId) : undefined;
    if (same) return res.json({ success: true, message: 'Photo already uploaded', data: same });
    throw conflict(`A report can hold at most ${MAX_REPORT_PHOTOS} photos`);
  }
  logger.info('Daily report photo stored', { reportId, userId: String(req.user._id), bytes: stored.size });
  res.status(201).json({ success: true, data: photo });
});

// A report photo, for its reporter or anyone with access to the project.
export const getReportPhoto = handle('load the report photo', async (req: Request, res: Response) => {
  const projectId = paramId(req, 'projectId');
  const reportId = paramId(req, 'reportId');
  const photoId = paramId(req, 'photoId');
  const report = await DailyReport.findOne({ _id: reportId, project: projectId }).select('reportedBy photos').lean();
  const allowed = !!report &&
    (String(report.reportedBy) === String(req.user._id) || (await hasProjectAccess(req.user._id, projectId)));
  const index = allowed ? report!.photos.findIndex(p => String(p._id) === photoId) : -1;
  if (index < 0) throw notFound('Photo not found');
  sendStoredFile(res, report!.photos[index], `site-report-${reportId}-photo-${index + 1}`);
});

// Get all reports for a project
export const getProjectReports = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { projectId } = req.params;
    const { startDate, endDate, status, reportedBy, reportType, page = 1, limit = 20 } = req.query;

    const filter: any = { project: projectId };

    if (startDate && endDate) {
      filter.reportDate = { $gte: new Date(startDate as string), $lte: new Date(endDate as string) };
    } else if (startDate) {
      filter.reportDate = { $gte: new Date(startDate as string) };
    } else if (endDate) {
      filter.reportDate = { $lte: new Date(endDate as string) };
    }

    if (status) filter.status = status;
    if (reportedBy) filter.reportedBy = reportedBy;
    if (reportType) filter.reportType = reportType;

    const skip = (Number(page) - 1) * Number(limit);

    const [reports, total] = await Promise.all([
      DailyReport.find(filter)
        .populate('reportedBy', 'name email')
        .populate('acknowledgedBy', 'name email')
        .sort({ reportDate: -1 })
        .skip(skip)
        .limit(Number(limit)),
      DailyReport.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: reports,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error: any) {
    logger.error('Get project reports error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get my reports for a project
export const getMyReports = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { projectId } = req.params;
    const { page = 1, limit = 20 } = req.query;

    const filter = { project: projectId, reportedBy: user._id };
    const skip = (Number(page) - 1) * Number(limit);

    const [reports, total] = await Promise.all([
      DailyReport.find(filter)
        .populate('acknowledgedBy', 'name email')
        .sort({ reportDate: -1 })
        .skip(skip)
        .limit(Number(limit)),
      DailyReport.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: reports,
      pagination: {
        total,
        page: Number(page),
        limit: Number(limit),
        pages: Math.ceil(total / Number(limit))
      }
    });
  } catch (error: any) {
    logger.error('Get my reports error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get a single report by ID
export const getReportById = async (req: Request, res: Response) => {
  try {
    const { projectId, reportId } = req.params;

    const report = await DailyReport.findOne({ _id: reportId, project: projectId })
      .populate('reportedBy', 'name email')
      .populate('acknowledgedBy', 'name email')
      .populate('blockers.resolvedBy', 'name email');

    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }

    res.json({ success: true, data: report });
  } catch (error: any) {
    logger.error('Get report by ID error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// Update a report (only own + not acknowledged)
export const updateDailyReport = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const projectId = paramId(req, 'projectId');
    const reportId = paramId(req, 'reportId');
    const updates = req.body;

    const report = await DailyReport.findOne({ _id: reportId, project: projectId });
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }

    if (report.reportedBy.toString() !== user._id.toString()) {
      return res.status(403).json({ success: false, message: 'You can only edit your own reports' });
    }

    if (report.status === 'acknowledged') {
      return res.status(400).json({ success: false, message: 'Cannot edit an acknowledged report' });
    }

    report.set(await parseReportFields(updates, projectId, report.blockers));

    // Re-validate against the template using the merged payload (existing + updates).
    const mergedForValidation = {
      activities: report.activities,
      blockers: report.blockers,
      nextSteps: report.nextSteps,
      financials: report.financials,
      customFieldValues: updates.customFieldValues ?? Object.fromEntries(report.customFieldValues || new Map())
    };
    const templateCheck = await validateReportAgainstTemplate(projectId, mergedForValidation);
    if (templateCheck.error) {
      return res.status(400).json({ success: false, message: templateCheck.error });
    }
    if (templateCheck.customFieldValues !== undefined) {
      report.customFieldValues = templateCheck.customFieldValues;
    }
    if (templateCheck.templateVersion !== undefined) {
      report.templateVersion = templateCheck.templateVersion;
    }

    await report.save();

    const populatedReport = await DailyReport.findById(report._id)
      .populate('reportedBy', 'name email')
      .populate('acknowledgedBy', 'name email');

    res.json({ success: true, data: populatedReport });
  } catch (error: any) {
    sendReportError(res, 'Update daily report error', error);
  }
};

// Acknowledge a report (manager action)
export const acknowledgeReport = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { projectId, reportId } = req.params;

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const isManager = !!project.managers?.some(m => m.toString() === user._id.toString());
    const isOwner = project.owner.toString() === user._id.toString();
    const admin = await isAdmin(user);

    if (!isManager && !isOwner && !admin) {
      return res.status(403).json({ success: false, message: 'Only project managers can acknowledge reports' });
    }

    const report = await DailyReport.findOneAndUpdate(
      { _id: reportId, project: projectId, status: 'submitted' },
      {
        status: 'acknowledged',
        acknowledgedBy: user._id,
        acknowledgedAt: new Date()
      },
      { new: true }
    )
      .populate('reportedBy', 'name email')
      .populate('acknowledgedBy', 'name email');

    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found or already acknowledged' });
    }

    res.json({ success: true, data: report });
  } catch (error: any) {
    logger.error('Acknowledge report error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// Delete a report (only drafts by the author)
export const deleteDailyReport = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { projectId, reportId } = req.params;

    const report = await DailyReport.findOne({ _id: reportId, project: projectId });
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }

    if (report.reportedBy.toString() !== user._id.toString()) {
      return res.status(403).json({ success: false, message: 'You can only delete your own reports' });
    }

    if (report.status !== 'draft') {
      return res.status(400).json({ success: false, message: 'Only draft reports can be deleted' });
    }

    await DailyReport.findByIdAndDelete(reportId);
    res.json({ success: true, message: 'Report deleted successfully' });
  } catch (error: any) {
    logger.error('Delete daily report error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get reporting status (compliance — who reported, who didn't)
export const getReportingStatus = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;
    const { date } = req.query;

    const targetDate = date ? new Date(date as string) : new Date();
    const startOfDay = new Date(targetDate);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(targetDate);
    endOfDay.setHours(23, 59, 59, 999);

    const project = await Project.findById(projectId)
      .populate('team', 'name email')
      .populate('managers', 'name email');

    if (!project) {
      return res.status(404).json({ success: false, message: 'Project not found' });
    }

    const reports = await DailyReport.find({
      project: projectId,
      reportDate: { $gte: startOfDay, $lte: endOfDay }
    }).populate('reportedBy', 'name email');

    const reportedUserIds = new Set(
      reports.map(r => (r.reportedBy as any)?._id?.toString()).filter(Boolean)
    );

    const members = [...(project.team || []), ...(project.managers || [])];
    const compliance = members.map((member: any) => {
      const memberId = member._id?.toString();
      return {
        user: { _id: member._id, name: member.name, email: member.email },
        hasReported: memberId ? reportedUserIds.has(memberId) : false,
        report:
          reports.find(r => (r.reportedBy as any)?._id?.toString() === memberId) || null
      };
    });

    const reported = compliance.filter(c => c.hasReported).length;
    const pending = compliance.filter(c => !c.hasReported).length;

    res.json({
      success: true,
      data: {
        date: targetDate,
        totalMembers: compliance.length,
        reported,
        pending,
        complianceRate: compliance.length > 0 ? Math.round((reported / compliance.length) * 100) : 0,
        members: compliance
      }
    });
  } catch (error: any) {
    logger.error('Get reporting status error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// Resolve a blocker (manager action)
export const resolveBlocker = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { projectId, reportId, blockerId } = req.params;

    const report = await DailyReport.findOne({ _id: reportId, project: projectId });
    if (!report) {
      return res.status(404).json({ success: false, message: 'Report not found' });
    }

    const blocker = (report.blockers as any).id(blockerId);
    if (!blocker) {
      return res.status(404).json({ success: false, message: 'Blocker not found' });
    }

    blocker.isResolved = true;
    blocker.resolvedAt = new Date();
    blocker.resolvedBy = user._id;

    await report.save();

    const populatedReport = await DailyReport.findById(report._id)
      .populate('reportedBy', 'name email')
      .populate('blockers.resolvedBy', 'name email');

    res.json({ success: true, data: populatedReport });
  } catch (error: any) {
    logger.error('Resolve blocker error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// Get all unresolved blockers for a project
export const getUnresolvedBlockers = async (req: Request, res: Response) => {
  try {
    const { projectId } = req.params;

    const reports = await DailyReport.find({
      project: projectId,
      'blockers.isResolved': false
    })
      .populate('reportedBy', 'name email')
      .populate('blockers.resolvedBy', 'name email')
      .sort({ reportDate: -1 });

    const blockers = reports.flatMap(report =>
      report.blockers
        .filter(b => !b.isResolved)
        .map(b => ({
          _id: (b as any)._id,
          description: b.description,
          severity: b.severity,
          reportId: report._id,
          reportDate: report.reportDate,
          reportedBy: report.reportedBy
        }))
    );

    res.json({ success: true, data: blockers });
  } catch (error: any) {
    logger.error('Get unresolved blockers error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// Cross-project reporting (org-wide dashboard)
// ==========================================

const toObjectIdArray = (input: any): mongoose.Types.ObjectId[] => {
  if (!input) return [];
  const arr = Array.isArray(input) ? input : String(input).split(',');
  const out: mongoose.Types.ObjectId[] = [];
  for (const raw of arr) {
    const s = String(raw).trim();
    if (mongoose.isValidObjectId(s)) out.push(new mongoose.Types.ObjectId(s));
  }
  return out;
};

const scopeProjectsByAccess = (
  accessible: { all: boolean; ids: mongoose.Types.ObjectId[] },
  requestedIds: mongoose.Types.ObjectId[]
): mongoose.Types.ObjectId[] | 'ALL' => {
  if (accessible.all) {
    return requestedIds.length > 0 ? requestedIds : 'ALL';
  }
  if (requestedIds.length === 0) return accessible.ids;
  const accessibleSet = new Set(accessible.ids.map(id => id.toString()));
  return requestedIds.filter(id => accessibleSet.has(id.toString()));
};

// GET /api/reporting/feed
export const getReportsFeed = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const accessible = await getAccessibleProjectIdsForUser(user as any);
    const requestedProjects = toObjectIdArray(req.query.projectIds);
    const scopedProjects = scopeProjectsByAccess(accessible, requestedProjects);

    if (scopedProjects !== 'ALL' && scopedProjects.length === 0) {
      return res.json({
        success: true,
        data: [],
        pagination: { total: 0, page: 1, limit: 0, pages: 0 }
      });
    }

    const filter: any = {};
    if (scopedProjects !== 'ALL') {
      filter.project = { $in: scopedProjects };
    }

    const userIds = toObjectIdArray(req.query.userIds);
    if (userIds.length > 0) filter.reportedBy = { $in: userIds };

    if (req.query.status) {
      const status = String(req.query.status);
      if (['draft', 'submitted', 'acknowledged'].includes(status)) {
        filter.status = status;
      }
    }

    if (req.query.from || req.query.to) {
      filter.reportDate = {};
      if (req.query.from) filter.reportDate.$gte = new Date(String(req.query.from));
      if (req.query.to) filter.reportDate.$lte = new Date(String(req.query.to));
    }

    if (req.query.hasBlockers === 'true') {
      filter['blockers.0'] = { $exists: true };
    }

    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));
    const skip = (page - 1) * limit;

    const [reports, total] = await Promise.all([
      DailyReport.find(filter)
        .populate('reportedBy', 'name email')
        .populate('project', 'name')
        .sort({ reportDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      DailyReport.countDocuments(filter)
    ]);

    res.json({
      success: true,
      data: reports,
      pagination: {
        total,
        page,
        limit,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error: any) {
    logger.error('Get reports feed error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/reporting/matrix
export const getReportsMatrix = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const accessible = await getAccessibleProjectIdsForUser(user as any);
    const requestedProjects = toObjectIdArray(req.query.projectIds);
    const scopedProjects = scopeProjectsByAccess(accessible, requestedProjects);

    const to = req.query.to ? new Date(String(req.query.to)) : new Date();
    const from = req.query.from
      ? new Date(String(req.query.from))
      : new Date(to.getTime() - 13 * 24 * 60 * 60 * 1000);

    const msPerDay = 24 * 60 * 60 * 1000;
    const rangeDays = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / msPerDay) + 1);
    if (rangeDays > 14) {
      return res.status(400).json({ success: false, message: 'Matrix date range capped at 14 days' });
    }

    const projectFilter: any = {};
    if (scopedProjects !== 'ALL') {
      if (scopedProjects.length === 0) {
        return res.json({ success: true, data: { members: [], projects: [], cells: {}, range: { from, to } } });
      }
      projectFilter._id = { $in: scopedProjects };
    }

    const projects = await Project.find(projectFilter)
      .select('_id name team managers owner')
      .limit(20)
      .lean();

    const projectIds = projects.map(p => p._id);

    const reports = await DailyReport.find({
      project: { $in: projectIds },
      reportDate: { $gte: from, $lte: to }
    })
      .populate('reportedBy', 'name email')
      .select('reportedBy project reportDate totalHours status')
      .lean();

    const memberMap = new Map<string, { _id: string; name: string; email?: string }>();
    for (const r of reports) {
      const u = r.reportedBy as any;
      if (u && u._id) {
        memberMap.set(u._id.toString(), { _id: u._id.toString(), name: u.name, email: u.email });
      }
    }

    const members = Array.from(memberMap.values()).slice(0, 50);
    const memberIdSet = new Set(members.map(m => m._id));

    const cells: Record<string, { hasReported: boolean; hours: number; status: string }> = {};
    for (const r of reports) {
      const u = r.reportedBy as any;
      if (!u || !memberIdSet.has(u._id.toString())) continue;
      const d = new Date(r.reportDate);
      const dateKey = d.toISOString().slice(0, 10);
      const key = `${u._id.toString()}__${r.project.toString()}__${dateKey}`;
      cells[key] = {
        hasReported: true,
        hours: r.totalHours || 0,
        status: r.status
      };
    }

    res.json({
      success: true,
      data: {
        members,
        projects: projects.map(p => ({ _id: p._id.toString(), name: p.name })),
        cells,
        range: { from, to, days: rangeDays }
      }
    });
  } catch (error: any) {
    logger.error('Get reports matrix error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/reporting/summary
export const getReportsFeedSummary = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const accessible = await getAccessibleProjectIdsForUser(user as any);
    const projectFilter = accessible.all ? {} : { project: { $in: accessible.ids } };

    if (!accessible.all && accessible.ids.length === 0) {
      return res.json({
        success: true,
        data: {
          reportsToday: 0,
          pendingAcknowledgments: 0,
          openBlockers: 0,
          complianceLast7d: 0
        }
      });
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);

    const sevenDaysAgo = new Date(startOfToday.getTime() - 6 * 24 * 60 * 60 * 1000);

    const [reportsToday, pendingAcknowledgments, blockerAgg, schedules, reportsLast7d] = await Promise.all([
      DailyReport.countDocuments({
        ...projectFilter,
        reportDate: { $gte: startOfToday, $lte: endOfToday }
      }),
      DailyReport.countDocuments({ ...projectFilter, status: 'submitted' }),
      DailyReport.aggregate([
        { $match: { ...projectFilter, 'blockers.0': { $exists: true } } },
        { $unwind: '$blockers' },
        { $match: { 'blockers.isResolved': false } },
        { $count: 'open' }
      ]),
      ReportingSchedule.find({
        ...(accessible.all ? {} : { project: { $in: accessible.ids } }),
        isActive: true
      })
        .select('project frequency requiredFrom')
        .lean(),
      DailyReport.countDocuments({
        ...projectFilter,
        reportDate: { $gte: sevenDaysAgo, $lte: endOfToday }
      })
    ]);

    const openBlockers = blockerAgg[0]?.open || 0;

    let expectedLast7d = 0;
    for (const sched of schedules) {
      const reporters = sched.requiredFrom?.length || 0;
      if (reporters === 0) continue;
      if (sched.frequency === 'daily') expectedLast7d += reporters * 7;
      else if (sched.frequency === 'weekly') expectedLast7d += reporters * 1;
      else if (sched.frequency === 'bi-weekly') expectedLast7d += Math.ceil(reporters * 0.5);
      else if (sched.frequency === 'monthly') expectedLast7d += Math.ceil(reporters * (7 / 30));
    }

    const complianceLast7d = expectedLast7d > 0
      ? Math.min(100, Math.round((reportsLast7d / expectedLast7d) * 100))
      : 0;

    res.json({
      success: true,
      data: {
        reportsToday,
        pendingAcknowledgments,
        openBlockers,
        complianceLast7d
      }
    });
  } catch (error: any) {
    logger.error('Get reports feed summary error', { message: error?.message });
    res.status(500).json({ success: false, message: error.message });
  }
};

// ==========================================
// Global single-report handlers (cross-project)
//
// These power /api/reporting/reports/:reportId — top-level URLs that don't
// know the projectId. Each one verifies the user has access to the report's
// parent project, then injects projectId into req.params and delegates to
// the existing project-scoped handler. Keeps business logic in one place.
// ==========================================

// Returns the report's projectId if the user can access it.
// On any failure, writes the error response and returns null.
const gateReportOrSend = async (
  reportId: string,
  user: any,
  res: Response
): Promise<string | null> => {
  if (!mongoose.isValidObjectId(reportId)) {
    res.status(400).json({ success: false, message: 'Invalid report id' });
    return null;
  }
  const report = await DailyReport.findById(reportId).select('project').lean();
  if (!report) {
    res.status(404).json({ success: false, message: 'Report not found' });
    return null;
  }
  const projectIdStr = report.project.toString();
  const access = await getAccessibleProjectIdsForUser(user);
  if (!access.all) {
    const allowed = access.ids.some(id => id.toString() === projectIdStr);
    if (!allowed) {
      res.status(403).json({ success: false, message: 'Access denied' });
      return null;
    }
  }
  return projectIdStr;
};

export const getReportByIdGlobal = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) return res.status(401).json({ success: false, message: 'Authentication required' });

  const projectId = await gateReportOrSend(req.params.reportId, user, res);
  if (!projectId) return;

  req.params.projectId = projectId;
  return getReportById(req, res);
};

export const updateReportGlobal = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) return res.status(401).json({ success: false, message: 'Authentication required' });

  const projectId = await gateReportOrSend(req.params.reportId, user, res);
  if (!projectId) return;

  req.params.projectId = projectId;
  return updateDailyReport(req, res);
};

export const acknowledgeReportGlobal = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) return res.status(401).json({ success: false, message: 'Authentication required' });

  const projectId = await gateReportOrSend(req.params.reportId, user, res);
  if (!projectId) return;

  req.params.projectId = projectId;
  return acknowledgeReport(req, res);
};

export const deleteReportGlobal = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) return res.status(401).json({ success: false, message: 'Authentication required' });

  const projectId = await gateReportOrSend(req.params.reportId, user, res);
  if (!projectId) return;

  req.params.projectId = projectId;
  return deleteDailyReport(req, res);
};

export const resolveBlockerGlobal = async (req: Request, res: Response) => {
  const user = req.user;
  if (!user) return res.status(401).json({ success: false, message: 'Authentication required' });

  const projectId = await gateReportOrSend(req.params.reportId, user, res);
  if (!projectId) return;

  req.params.projectId = projectId;
  return resolveBlocker(req, res);
};
