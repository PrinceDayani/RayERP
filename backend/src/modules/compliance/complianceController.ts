import { Request, Response } from 'express';
import mongoose from 'mongoose';
import ComplianceInstrument, {
  INSTRUMENT_KINDS,
  INSTRUMENT_STATUSES,
  INSTRUMENT_TYPES,
  IComplianceInstrument,
  InstrumentKind,
  InstrumentStatus,
  InstrumentType,
  kindOf
} from './ComplianceInstrument';
import { RegisterFilters, RowSource, daysUntil, listRegister, parseDay, registerDashboard, todayUtc } from './complianceRegister';
import { StoredFile, complianceFilePath, removeComplianceFile, storeComplianceFile } from './complianceFiles';
import Project from '../../models/Project';
import Tender from '../../models/Tender';
import Contact from '../../models/Contact';
import { logger } from '../../utils/logger';

const MAX_ATTACHMENTS = 30;
const MAX_AMOUNT = 1e13;
const isId = (value: unknown): value is string => typeof value === 'string' && mongoose.Types.ObjectId.isValid(value);
const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const TEXT_FIELDS: Array<{ key: 'number' | 'issuer' | 'beneficiary' | 'description'; max: number; required?: boolean; label: string }> = [
  { key: 'number', max: 100, required: true, label: 'Number' },
  { key: 'issuer', max: 150, required: true, label: 'Issuer' },
  { key: 'beneficiary', max: 200, label: 'Beneficiary' },
  { key: 'description', max: 1000, label: 'Description' }
];
const DATE_FIELDS = ['issueDate', 'validTill', 'claimPeriodEnd'] as const;
const LINKS = [
  { key: 'project', model: Project, label: 'Project' },
  { key: 'tender', model: Tender, label: 'Tender' },
  { key: 'contact', model: Contact, label: 'Contact' }
] as const;

const blank = (value: unknown) => value === null || value === undefined || value === '';

/**
 * Whitelisted, validated fields for a create ([current] absent) or an update. A field sent as
 * null or "" is cleared. Returns the values to set, or the first problem found.
 */
const readInstrument = async (
  body: any,
  current?: IComplianceInstrument
): Promise<{ data?: Record<string, unknown>; error?: string }> => {
  const data: Record<string, unknown> = {};

  if (body.type !== undefined || !current) {
    if (!INSTRUMENT_TYPES.includes(body.type)) return { error: `type must be one of ${INSTRUMENT_TYPES.join(', ')}` };
    data.type = body.type;
  }

  for (const { key, max, required, label } of TEXT_FIELDS) {
    if (body[key] === undefined && current) continue;
    const text = blank(body[key]) ? '' : String(body[key]).trim();
    if (required && !text) return { error: `${label} is required` };
    if (text.length > max) return { error: `${label} must be ${max} characters or fewer` };
    data[key] = text || undefined;
  }

  if (body.amount !== undefined) {
    if (blank(body.amount)) data.amount = undefined;
    else {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) return { error: 'amount must be a positive number' };
      data.amount = Math.round(amount * 100) / 100;
    }
  }
  if (body.currency !== undefined && body.currency !== 'INR') return { error: 'Only INR is supported' };

  for (const key of DATE_FIELDS) {
    if (body[key] === undefined) continue;
    if (blank(body[key])) data[key] = undefined;
    else {
      const day = parseDay(body[key]);
      if (!day) return { error: `${key} must be a date (YYYY-MM-DD)` };
      data[key] = day;
    }
  }

  for (const { key, model, label } of LINKS) {
    if (body[key] === undefined) continue;
    if (blank(body[key])) {
      data[key] = undefined;
      continue;
    }
    if (!isId(body[key])) return { error: `${label} id is not valid` };
    if (!(await (model as any).exists({ _id: body[key] }))) return { error: `${label} not found` };
    data[key] = new mongoose.Types.ObjectId(body[key]);
  }

  // Rules on the record as it will be after this change.
  const merged = (key: string) => (key in data ? data[key] : (current as any)?.[key]);
  const type = merged('type') as InstrumentType;
  const kind = kindOf(type);
  const validTill = merged('validTill') as Date | undefined;
  const issueDate = merged('issueDate') as Date | undefined;
  const claimPeriodEnd = merged('claimPeriodEnd') as Date | undefined;
  if (kind === 'guarantee' && !(Number(merged('amount')) > 0)) return { error: 'A bank guarantee needs an amount' };
  if (kind !== 'licence' && !validTill) return { error: 'Valid till is required' };
  if (issueDate && validTill && issueDate > validTill) return { error: 'Issue date must be on or before valid till' };
  if (claimPeriodEnd && validTill && claimPeriodEnd < validTill) return { error: 'Claim period end must be on or after valid till' };

  return { data };
};

const applyFields = (doc: IComplianceInstrument, data: Record<string, unknown>) => {
  for (const [key, value] of Object.entries(data)) doc.set(key, value);
};

const DETAIL_POPULATE = [
  { path: 'project', select: 'name jobNumber' },
  { path: 'tender', select: 'tenderNumber title' },
  { path: 'contact', select: 'name company' },
  { path: 'createdBy', select: 'name email' },
  { path: 'updatedBy', select: 'name email' },
  { path: 'extensions.recordedBy', select: 'name email' },
  { path: 'attachments.uploadedBy', select: 'name email' }
];

/** API shape of one record: computed status and days left; stored file names stay internal. */
const present = (doc: any) => {
  const today = todayUtc();
  const validTill = doc.validTill ? new Date(doc.validTill) : null;
  const effectiveStatus =
    validTill && ['active', 'extended'].includes(doc.status) && validTill < today ? 'expired' : doc.status;
  return {
    ...doc,
    kind: kindOf(doc.type),
    effectiveStatus,
    daysLeft: validTill ? daysUntil(validTill, today) : null,
    attachments: (doc.attachments || []).map(({ storedName, ...attachment }: any) => attachment)
  };
};

const loadDetail = (id: string) =>
  ComplianceInstrument.findById(id).populate(DETAIL_POPULATE).lean().then(doc => (doc ? present(doc) : null));

const notFound = (res: Response) => res.status(404).json({ success: false, message: 'Instrument not found' });
const invalidId = (res: Response) => res.status(400).json({ success: false, message: 'Invalid instrument id' });

const readFilters = (query: any): { filters?: RegisterFilters; error?: string } => {
  const filters: RegisterFilters = {};
  if (query.kind) {
    if (!INSTRUMENT_KINDS.includes(query.kind)) return { error: 'Unknown kind' };
    filters.kind = query.kind as InstrumentKind;
  }
  if (query.type) {
    if (!INSTRUMENT_TYPES.includes(query.type)) return { error: 'Unknown type' };
    filters.type = query.type as InstrumentType;
  }
  if (query.status) {
    if (!INSTRUMENT_STATUSES.includes(query.status)) return { error: 'Unknown status' };
    filters.status = query.status as InstrumentStatus;
  }
  if (query.source) {
    if (!['register', 'tender'].includes(query.source)) return { error: 'source must be register or tender' };
    filters.source = query.source as RowSource;
  }
  if (query.project) {
    if (!isId(query.project)) return { error: 'Invalid project id' };
    filters.project = new mongoose.Types.ObjectId(query.project);
  }
  if (query.expiringWithin !== undefined && query.expiringWithin !== '') {
    const days = Number(query.expiringWithin);
    if (!Number.isInteger(days) || days < 0 || days > 366) return { error: 'expiringWithin must be 0-366 days' };
    filters.expiringWithin = days;
  }
  if (typeof query.q === 'string' && query.q.trim()) filters.q = query.q.trim().slice(0, 100);
  return { filters };
};

// Register: our records plus tenders' EMD / performance guarantees, soonest expiry first.
export const listInstruments = async (req: Request, res: Response) => {
  try {
    const { filters, error } = readFilters(req.query);
    if (error) return res.status(400).json({ success: false, message: error });
    const page = Math.max(1, parseInt(String(req.query.page ?? '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit ?? '25'), 10) || 25));
    const result = await listRegister(filters!, page, limit);
    res.json({ success: true, data: result.rows, pagination: { page, limit, total: result.total, pages: result.pages } });
  } catch (error: any) {
    logger.error('List compliance register error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error fetching the register' });
  }
};

export const getDashboard = async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: await registerDashboard() });
  } catch (error: any) {
    logger.error('Compliance dashboard error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error building the compliance dashboard' });
  }
};

export const getInstrument = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return invalidId(res);
    const instrument = await loadDetail(req.params.id);
    if (!instrument) return notFound(res);
    res.json({ success: true, data: instrument });
  } catch (error: any) {
    logger.error('Get compliance instrument error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error fetching the instrument' });
  }
};

export const createInstrument = async (req: Request, res: Response) => {
  try {
    const { data, error } = await readInstrument(req.body || {});
    if (error) return res.status(400).json({ success: false, message: error });
    const instrument = new ComplianceInstrument({ currency: 'INR', status: 'active', createdBy: req.user._id, updatedBy: req.user._id });
    applyFields(instrument, data!);
    await instrument.save();
    logger.info('Compliance instrument created', { userId: req.user._id.toString(), instrumentId: instrument._id.toString(), type: instrument.type });
    res.status(201).json({ success: true, data: await loadDetail(instrument._id.toString()) });
  } catch (error: any) {
    logger.error('Create compliance instrument error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error saving the instrument' });
  }
};

export const updateInstrument = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return invalidId(res);
    const instrument = await ComplianceInstrument.findById(req.params.id);
    if (!instrument) return notFound(res);
    const { data, error } = await readInstrument(req.body || {}, instrument);
    if (error) return res.status(400).json({ success: false, message: error });
    applyFields(instrument, { ...data, updatedBy: req.user._id });
    await instrument.save();
    logger.info('Compliance instrument updated', { userId: req.user._id.toString(), instrumentId: instrument._id.toString() });
    res.json({ success: true, data: await loadDetail(instrument._id.toString()) });
  } catch (error: any) {
    logger.error('Update compliance instrument error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error saving the instrument' });
  }
};

// Statuses set by hand; "extended" comes only from recording an extension.
const MANUAL_STATUSES: InstrumentStatus[] = ['active', 'released', 'invoked', 'expired'];

export const setInstrumentStatus = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return invalidId(res);
    const status = req.body?.status as InstrumentStatus;
    if (!MANUAL_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: `status must be one of ${MANUAL_STATUSES.join(', ')}` });
    }
    const date = blank(req.body?.date) ? todayUtc() : parseDay(req.body.date);
    if (!date) return res.status(400).json({ success: false, message: 'date must be a date (YYYY-MM-DD)' });
    const note = blank(req.body?.note) ? undefined : String(req.body.note).trim();
    if (note && note.length > 1000) return res.status(400).json({ success: false, message: 'Note must be 1000 characters or fewer' });

    const instrument = await ComplianceInstrument.findById(req.params.id);
    if (!instrument) return notFound(res);
    instrument.set({ status, statusDate: date, statusNote: note, updatedBy: req.user._id });
    await instrument.save();
    logger.info('Compliance instrument status changed', { userId: req.user._id.toString(), instrumentId: instrument._id.toString(), status });
    res.json({ success: true, data: await loadDetail(instrument._id.toString()) });
  } catch (error: any) {
    logger.error('Set compliance status error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error changing the status' });
  }
};

const attachmentFrom = (stored: StoredFile, req: Request, label?: string) => ({
  _id: new mongoose.Types.ObjectId(),
  ...stored,
  label,
  uploadedBy: req.user._id,
  uploadedAt: new Date()
});

// New validity date (and optionally claim end), with the bank's amendment or renewed policy.
export const addExtension = async (req: Request, res: Response) => {
  let stored: StoredFile | undefined;
  try {
    if (!isId(req.params.id)) return invalidId(res);
    const newValidTill = parseDay(req.body?.newValidTill);
    if (!newValidTill) return res.status(400).json({ success: false, message: 'New valid till must be a date (YYYY-MM-DD)' });
    const newClaimPeriodEnd = blank(req.body?.newClaimPeriodEnd) ? undefined : parseDay(req.body.newClaimPeriodEnd);
    if (newClaimPeriodEnd === null) return res.status(400).json({ success: false, message: 'New claim period end must be a date (YYYY-MM-DD)' });
    if (newClaimPeriodEnd && newClaimPeriodEnd < newValidTill) {
      return res.status(400).json({ success: false, message: 'Claim period end must be on or after the new valid till' });
    }
    const note = blank(req.body?.note) ? undefined : String(req.body.note).trim();
    if (note && note.length > 1000) return res.status(400).json({ success: false, message: 'Note must be 1000 characters or fewer' });

    const instrument = await ComplianceInstrument.findById(req.params.id);
    if (!instrument) return notFound(res);
    if (instrument.status === 'released' || instrument.status === 'invoked') {
      return res.status(409).json({ success: false, message: `A ${instrument.status} instrument cannot be extended` });
    }
    if (instrument.validTill && newValidTill <= instrument.validTill) {
      return res.status(400).json({ success: false, message: 'New valid till must be after the current valid till' });
    }
    if (req.file && instrument.attachments.length >= MAX_ATTACHMENTS) {
      return res.status(400).json({ success: false, message: `An instrument can hold at most ${MAX_ATTACHMENTS} attachments` });
    }

    let documentId: mongoose.Types.ObjectId | undefined;
    if (req.file) {
      const result = await storeComplianceFile(req.file);
      if ('error' in result) return res.status(400).json({ success: false, message: result.error });
      stored = result;
      const attachment = attachmentFrom(stored, req, `Extension to ${newValidTill.toISOString().slice(0, 10)}`);
      documentId = attachment._id;
      instrument.attachments.push(attachment as any);
    }

    instrument.extensions.push({
      previousValidTill: instrument.validTill,
      newValidTill,
      newClaimPeriodEnd,
      note,
      document: documentId,
      recordedBy: req.user._id,
      recordedAt: new Date()
    } as any);
    instrument.set({
      validTill: newValidTill,
      ...(newClaimPeriodEnd ? { claimPeriodEnd: newClaimPeriodEnd } : {}),
      status: 'extended',
      statusDate: todayUtc(),
      updatedBy: req.user._id
    });
    await instrument.save();
    stored = undefined;
    logger.info('Compliance instrument extended', { userId: req.user._id.toString(), instrumentId: instrument._id.toString() });
    res.status(201).json({ success: true, data: await loadDetail(instrument._id.toString()) });
  } catch (error: any) {
    logger.error('Extend compliance instrument error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error recording the extension' });
  } finally {
    if (stored) await removeComplianceFile(stored.storedName);
  }
};

export const addAttachment = async (req: Request, res: Response) => {
  let stored: StoredFile | undefined;
  try {
    if (!isId(req.params.id)) return invalidId(res);
    if (!req.file) return res.status(400).json({ success: false, message: 'Attach a file in the "file" field' });
    const label = blank(req.body?.label) ? undefined : String(req.body.label).trim().slice(0, 120);

    const instrument = await ComplianceInstrument.findById(req.params.id);
    if (!instrument) return notFound(res);
    if (instrument.attachments.length >= MAX_ATTACHMENTS) {
      return res.status(400).json({ success: false, message: `An instrument can hold at most ${MAX_ATTACHMENTS} attachments` });
    }

    const result = await storeComplianceFile(req.file);
    if ('error' in result) return res.status(400).json({ success: false, message: result.error });
    stored = result;
    instrument.attachments.push(attachmentFrom(stored, req, label) as any);
    instrument.set('updatedBy', req.user._id);
    await instrument.save();
    stored = undefined;
    logger.info('Compliance attachment added', { userId: req.user._id.toString(), instrumentId: instrument._id.toString() });
    res.status(201).json({ success: true, data: await loadDetail(instrument._id.toString()) });
  } catch (error: any) {
    logger.error('Add compliance attachment error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error saving the attachment' });
  } finally {
    if (stored) await removeComplianceFile(stored.storedName);
  }
};

// Authenticated download; always served as an attachment with the type found at upload.
export const downloadAttachment = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id) || !isId(req.params.attachmentId)) return invalidId(res);
    const instrument = await ComplianceInstrument.findById(req.params.id).select('attachments').lean();
    if (!instrument) return notFound(res);
    const attachment = instrument.attachments.find(a => String(a._id) === req.params.attachmentId);
    const filePath = attachment ? complianceFilePath(attachment.storedName) : null;
    if (!attachment || !filePath) return res.status(404).json({ success: false, message: 'Attachment not found' });

    res.attachment(attachment.fileName);
    res.type(attachment.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath, err => {
      if (err) {
        logger.error('Error streaming compliance attachment', { instrumentId: req.params.id, message: err.message });
        if (!res.headersSent) res.status(404).json({ success: false, message: 'Attachment file not found' });
      }
    });
  } catch (error: any) {
    logger.error('Download compliance attachment error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error downloading the attachment' });
  }
};

export const deleteAttachment = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id) || !isId(req.params.attachmentId)) return invalidId(res);
    const instrument = await ComplianceInstrument.findById(req.params.id);
    if (!instrument) return notFound(res);
    const attachment = instrument.attachments.find(a => String(a._id) === req.params.attachmentId);
    if (!attachment) return res.status(404).json({ success: false, message: 'Attachment not found' });

    const storedName = attachment.storedName;
    instrument.set('attachments', instrument.attachments.filter(a => String(a._id) !== req.params.attachmentId));
    instrument.extensions.forEach(extension => {
      if (String(extension.document) === req.params.attachmentId) extension.document = undefined;
    });
    instrument.set('updatedBy', req.user._id);
    await instrument.save();
    await removeComplianceFile(storedName);
    logger.info('Compliance attachment deleted', { userId: req.user._id.toString(), instrumentId: instrument._id.toString() });
    res.json({ success: true, data: await loadDetail(instrument._id.toString()) });
  } catch (error: any) {
    logger.error('Delete compliance attachment error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error deleting the attachment' });
  }
};

export const deleteInstrument = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return invalidId(res);
    const instrument = await ComplianceInstrument.findById(req.params.id);
    if (!instrument) return notFound(res);
    const files = instrument.attachments.map(a => a.storedName);
    await instrument.deleteOne();
    await Promise.all(files.map(removeComplianceFile));
    logger.info('Compliance instrument deleted', { userId: req.user._id.toString(), instrumentId: instrument._id.toString() });
    res.json({ success: true, message: 'Instrument deleted' });
  } catch (error: any) {
    logger.error('Delete compliance instrument error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error deleting the instrument' });
  }
};

const LOOKUP_LIMIT = 20;

// Id and name only, for the project / tender / contact pickers on the instrument form.
export const lookup = async (req: Request, res: Response) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 100) : '';
    const pattern = q ? new RegExp(escapeRegex(q), 'i') : null;
    let items: Array<{ _id: string; label: string; detail?: string }>;

    switch (req.params.kind) {
      case 'project': {
        const projects = await Project.find(pattern ? { $or: [{ name: pattern }, { jobNumber: pattern }] } : {})
          .select('name jobNumber')
          .sort({ updatedAt: -1 })
          .limit(LOOKUP_LIMIT)
          .lean();
        items = projects.map(p => ({ _id: String(p._id), label: p.name, detail: (p as any).jobNumber }));
        break;
      }
      case 'tender': {
        const tenders = await Tender.find(pattern ? { $or: [{ tenderNumber: pattern }, { title: pattern }] } : {})
          .select('tenderNumber title')
          .sort({ updatedAt: -1 })
          .limit(LOOKUP_LIMIT)
          .lean();
        items = tenders.map(t => ({ _id: String(t._id), label: t.title, detail: t.tenderNumber }));
        break;
      }
      case 'contact': {
        // Shared contacts and the caller's own personal ones, as the contacts module shows them.
        const visible = { $or: [{ visibilityLevel: 'universal' }, { visibilityLevel: 'personal', createdBy: req.user._id }] };
        const filter = pattern ? { $and: [visible, { $or: [{ name: pattern }, { company: pattern }] }] } : visible;
        const contacts = await Contact.find(filter).select('name company').sort({ name: 1 }).limit(LOOKUP_LIMIT).lean();
        items = contacts.map(c => ({ _id: String(c._id), label: c.name, detail: c.company }));
        break;
      }
      default:
        return res.status(400).json({ success: false, message: 'kind must be project, tender or contact' });
    }
    res.json({ success: true, data: items });
  } catch (error: any) {
    logger.error('Compliance lookup error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error searching' });
  }
};
