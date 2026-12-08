import { Request, Response } from 'express';
import Equipment, { DOCUMENT_TYPES, EQUIPMENT_CATEGORIES, METER_TYPES, RATE_BASES, IEquipment } from './Equipment';
import EquipmentDeployment from './EquipmentDeployment';
import EquipmentLog from './EquipmentLog';
import EquipmentBreakdown from './EquipmentBreakdown';
import MaintenancePlan from './MaintenancePlan';
import Contact from '../../models/Contact';
import { generateDocumentNumber } from '../../utils/journalNumberGenerator';
import { logger } from '../../utils/logger';
import {
  PlantError, escapeRegex, fail, isDay, isId, pageParams, readAmount, readText, returnToService, sendPage, today
} from './plantHelpers';

const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;
const CODE = /^[A-Z0-9][A-Z0-9/-]{0,29}$/;

type Read = { data?: Record<string, unknown>; error?: string };

// Whitelisted fields only; dotted hire paths so a partial update leaves other terms alone.
const readEquipment = (body: any, partial: boolean): Read => {
  const data: Record<string, unknown> = {};
  if (body.code !== undefined) {
    const code = readText(body.code, 30).toUpperCase();
    if (code && !CODE.test(code)) return { error: 'code may use letters, digits, dashes and slashes (up to 30)' };
    if (!code && partial) return { error: 'code cannot be blank' };
    if (code) data.code = code;
  }
  if (body.name !== undefined || !partial) {
    const name = readText(body.name, 120);
    if (!name) return { error: 'name is required (up to 120 characters)' };
    data.name = name;
  }
  if (body.category !== undefined || !partial) {
    if (!EQUIPMENT_CATEGORIES.includes(body.category)) return { error: `category must be one of ${EQUIPMENT_CATEGORIES.join(', ')}` };
    data.category = body.category;
  }
  for (const field of ['make', 'machineModel', 'serialNumber'] as const) {
    if (body[field] !== undefined) data[field] = readText(body[field], 60);
  }
  if (body.registrationNumber !== undefined) data.registrationNumber = readText(body.registrationNumber, 30).toUpperCase();
  if (body.year !== undefined) {
    if (body.year === null || body.year === '') data.year = undefined;
    else {
      const year = Number(body.year);
      if (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1) return { error: 'year must be a four-digit year from 1950' };
      data.year = year;
    }
  }
  if (body.meterType !== undefined) {
    if (!METER_TYPES.includes(body.meterType)) return { error: 'meterType must be hours or km' };
    data.meterType = body.meterType;
  }
  if (body.ownership !== undefined || !partial) {
    if (!['owned', 'hired'].includes(body.ownership)) return { error: 'ownership must be owned or hired' };
    data.ownership = body.ownership;
  }
  if (body.hire !== undefined && body.hire !== null) {
    const hire = body.hire;
    if (typeof hire !== 'object') return { error: 'hire must be an object' };
    if (hire.vendor !== undefined) {
      if (hire.vendor !== null && hire.vendor !== '' && !isId(hire.vendor)) return { error: 'Invalid vendor id' };
      data['hire.vendor'] = hire.vendor || undefined;
    }
    if (hire.vendorState !== undefined) data['hire.vendorState'] = readText(hire.vendorState, 60);
    if (hire.vendorGstin !== undefined) {
      const gstin = readText(hire.vendorGstin, 15).toUpperCase();
      if (gstin && !GSTIN.test(gstin)) return { error: 'vendor GSTIN is not valid' };
      data['hire.vendorGstin'] = gstin;
    }
    if (hire.rateBasis !== undefined) {
      if (!RATE_BASES.includes(hire.rateBasis)) return { error: 'rate basis must be hour, day or month' };
      data['hire.rateBasis'] = hire.rateBasis;
    }
    for (const [field, label, max] of [['rate', 'hire rate', 1e9], ['minimumBilling', 'minimum billing', 100000], ['gstRate', 'GST rate', 28]] as const) {
      if (hire[field] === undefined) continue;
      const { value, error } = readAmount(hire[field], label, max);
      if (error) return { error };
      data[`hire.${field}`] = value;
    }
  }
  if (body.purchaseValue !== undefined) {
    const { value, error } = readAmount(body.purchaseValue, 'purchase value');
    if (error) return { error };
    data.purchaseValue = value;
  }
  if (body.purchaseDate !== undefined) {
    if (body.purchaseDate && !isDay(body.purchaseDate)) return { error: 'purchase date must be YYYY-MM-DD' };
    data.purchaseDate = body.purchaseDate || undefined;
  }
  if (body.notes !== undefined) data.notes = readText(body.notes, 1000);
  return { data };
};

// Hired machines need complete hire terms with a vendor contact; owned machines keep no hire
// terms, hired ones no purchase details.
const checkOwnership = async (equipment: IEquipment): Promise<string | null> => {
  if (equipment.ownership === 'hired') {
    const hire = equipment.hire;
    if (!hire?.vendor) return 'Hired equipment needs a vendor';
    if (!hire.rateBasis) return 'Hired equipment needs a hire rate basis (hour, day or month)';
    if (hire.rate === undefined || hire.rate === null) return 'Hired equipment needs a hire rate';
    const vendor = await Contact.findOne({ _id: hire.vendor, isVendor: true }).select('_id').lean();
    if (!vendor) return 'The vendor must be a contact marked as a vendor';
    equipment.set({ purchaseValue: undefined, purchaseDate: undefined });
  } else {
    equipment.set('hire', undefined);
  }
  return null;
};

const VENDOR_FIELDS = 'name company';

export const listEquipment = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req);
    const filter: Record<string, unknown> = {};
    const { category, status, ownership, vendor, search } = req.query;
    if (category) {
      if (!EQUIPMENT_CATEGORIES.includes(category as any)) return res.status(400).json({ success: false, message: 'Unknown category' });
      filter.category = category;
    }
    if (status) {
      const statuses = String(status).split(',');
      if (statuses.some(s => !['available', 'deployed', 'under-maintenance', 'breakdown', 'disposed'].includes(s))) {
        return res.status(400).json({ success: false, message: 'Unknown status' });
      }
      filter.status = { $in: statuses };
    }
    if (ownership) {
      if (!['owned', 'hired'].includes(String(ownership))) return res.status(400).json({ success: false, message: 'ownership must be owned or hired' });
      filter.ownership = ownership;
    }
    if (vendor) {
      if (!isId(vendor)) return res.status(400).json({ success: false, message: 'Invalid vendor id' });
      filter['hire.vendor'] = vendor;
    }
    if (typeof search === 'string' && search.trim()) {
      const pattern = new RegExp(escapeRegex(search.trim().slice(0, 60)), 'i');
      filter.$or = [{ code: pattern }, { name: pattern }, { registrationNumber: pattern }, { serialNumber: pattern }];
    }
    const [items, total] = await Promise.all([
      Equipment.find(filter)
        .select('-documents.notes')
        .populate('hire.vendor', VENDOR_FIELDS)
        .populate({ path: 'currentDeployment', select: 'project site fromDate toDate', populate: { path: 'project', select: 'name' } })
        .sort({ code: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Equipment.countDocuments(filter)
    ]);
    sendPage(res, items, total, page, limit);
  } catch (error) {
    fail(res, error, 'Error fetching equipment');
  }
};

export const getEquipment = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
    const equipment = await Equipment.findById(req.params.id)
      .populate('hire.vendor', VENDOR_FIELDS)
      .populate({ path: 'currentDeployment', select: 'project site fromDate toDate', populate: { path: 'project', select: 'name' } })
      .populate('createdBy', 'name email')
      .lean();
    if (!equipment) return res.status(404).json({ success: false, message: 'Equipment not found' });
    const [lastLog, openBreakdowns, activePlans] = await Promise.all([
      EquipmentLog.findOne({ equipment: equipment._id, status: { $ne: 'rejected' } }).sort({ date: -1 }).select('date meterEnd').lean(),
      EquipmentBreakdown.countDocuments({ equipment: equipment._id, status: 'open' }),
      MaintenancePlan.countDocuments({ equipment: equipment._id, active: true })
    ]);
    res.json({
      success: true,
      data: { ...equipment, lastMeterReading: lastLog?.meterEnd ?? null, lastLogDate: lastLog?.date ?? null, openBreakdowns, activePlans }
    });
  } catch (error) {
    fail(res, error, 'Error fetching equipment', { equipmentId: req.params.id });
  }
};

export const createEquipment = async (req: Request, res: Response) => {
  try {
    const { data, error } = readEquipment(req.body || {}, false);
    if (error) return res.status(400).json({ success: false, message: error });
    const equipment = new Equipment({ status: 'available', createdBy: req.user!._id, updatedBy: req.user!._id });
    equipment.set(data);
    const problem = await checkOwnership(equipment);
    if (problem) return res.status(400).json({ success: false, message: problem });
    if (!equipment.code) equipment.code = await generateDocumentNumber('EQ');
    await equipment.save();
    logger.info('Equipment registered', { userId: String(req.user!._id), equipmentId: String(equipment._id), code: equipment.code });
    res.status(201).json({ success: true, data: equipment });
  } catch (error: any) {
    if (error?.code === 11000) return res.status(409).json({ success: false, message: 'Another machine already uses that code' });
    fail(res, error, 'Error registering equipment');
  }
};

export const updateEquipment = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
    const { data, error } = readEquipment(req.body || {}, true);
    if (error) return res.status(400).json({ success: false, message: error });
    const equipment = await Equipment.findById(req.params.id);
    if (!equipment) return res.status(404).json({ success: false, message: 'Equipment not found' });
    if (data!.meterType && data!.meterType !== equipment.meterType && (await EquipmentLog.exists({ equipment: equipment._id }))) {
      return res.status(409).json({ success: false, message: 'The meter type cannot change once logs have been recorded' });
    }
    equipment.set({ ...data, updatedBy: req.user!._id });
    const problem = await checkOwnership(equipment);
    if (problem) return res.status(400).json({ success: false, message: problem });
    await equipment.save();
    logger.info('Equipment updated', { userId: String(req.user!._id), equipmentId: String(equipment._id) });
    res.json({ success: true, data: equipment });
  } catch (error: any) {
    if (error?.code === 11000) return res.status(409).json({ success: false, message: 'Another machine already uses that code' });
    fail(res, error, 'Error updating equipment', { equipmentId: req.params.id });
  }
};

// Manual status changes. Deployed and breakdown are set by deploy / release and the breakdown
// register; "available" returns the machine to service (deployed again if a deployment covers today).
export const setEquipmentStatus = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
    const status = req.body?.status;
    if (!['available', 'under-maintenance', 'disposed'].includes(status)) {
      return res.status(400).json({ success: false, message: 'status must be available, under-maintenance or disposed' });
    }
    const equipment = await Equipment.findById(req.params.id);
    if (!equipment) return res.status(404).json({ success: false, message: 'Equipment not found' });

    if (status === 'disposed') {
      const open = await EquipmentDeployment.exists({ equipment: equipment._id, $or: [{ toDate: null }, { toDate: { $gte: today() } }] });
      if (open) return res.status(409).json({ success: false, message: 'Release the current or planned deployment before disposing of the machine' });
      equipment.set({ status: 'disposed', currentDeployment: null });
    } else if (status === 'under-maintenance') {
      if (equipment.status === 'disposed') return res.status(409).json({ success: false, message: 'A disposed machine cannot go under maintenance' });
      equipment.status = 'under-maintenance';
    } else {
      if (await EquipmentBreakdown.exists({ equipment: equipment._id, status: 'open' })) {
        return res.status(409).json({ success: false, message: 'Resolve the open breakdown first' });
      }
      equipment.set(await returnToService(equipment._id));
    }
    equipment.updatedBy = req.user!._id;
    await equipment.save();
    logger.info('Equipment status changed', { userId: String(req.user!._id), equipmentId: String(equipment._id), status: equipment.status });
    res.json({ success: true, data: equipment });
  } catch (error) {
    fail(res, error, 'Error changing equipment status', { equipmentId: req.params.id });
  }
};

// One current entry per document type; saving a renewal replaces the previous entry.
export const saveDocument = async (req: Request, res: Response) => {
  try {
    const { id, type } = req.params;
    if (!isId(id)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
    if (!DOCUMENT_TYPES.includes(type as any)) return res.status(400).json({ success: false, message: `document type must be one of ${DOCUMENT_TYPES.join(', ')}` });
    const body = req.body || {};
    if (!isDay(body.expiresOn)) return res.status(400).json({ success: false, message: 'expiry date is required (YYYY-MM-DD)' });
    if (body.issuedOn && !isDay(body.issuedOn)) return res.status(400).json({ success: false, message: 'issue date must be YYYY-MM-DD' });
    if (body.issuedOn && body.issuedOn > body.expiresOn) return res.status(400).json({ success: false, message: 'The expiry date is before the issue date' });

    const equipment = await Equipment.findById(id);
    if (!equipment) throw new PlantError(404, 'Equipment not found');
    const entry = {
      type: type as typeof DOCUMENT_TYPES[number],
      number: readText(body.number, 60),
      issuedOn: body.issuedOn || undefined,
      expiresOn: body.expiresOn,
      notes: readText(body.notes, 300)
    };
    equipment.documents = [...equipment.documents.filter(d => d.type !== type), entry];
    equipment.updatedBy = req.user!._id;
    await equipment.save();
    logger.info('Equipment document saved', { userId: String(req.user!._id), equipmentId: id, type });
    res.json({ success: true, data: equipment.documents });
  } catch (error) {
    fail(res, error, 'Error saving the document', { equipmentId: req.params.id });
  }
};

export const deleteDocument = async (req: Request, res: Response) => {
  try {
    const { id, type } = req.params;
    if (!isId(id)) return res.status(400).json({ success: false, message: 'Invalid equipment id' });
    const equipment = await Equipment.findById(id);
    if (!equipment) return res.status(404).json({ success: false, message: 'Equipment not found' });
    const remaining = equipment.documents.filter(d => d.type !== type);
    if (remaining.length === equipment.documents.length) return res.status(404).json({ success: false, message: 'Document not found' });
    equipment.documents = remaining;
    equipment.updatedBy = req.user!._id;
    await equipment.save();
    logger.info('Equipment document removed', { userId: String(req.user!._id), equipmentId: id, type });
    res.json({ success: true, data: equipment.documents });
  } catch (error) {
    fail(res, error, 'Error removing the document', { equipmentId: req.params.id });
  }
};
