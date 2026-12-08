import { Request, Response } from 'express';
import { ClientSession } from 'mongoose';
import Equipment from './Equipment';
import EquipmentLog from './EquipmentLog';
import HireBill from './HireBill';
import Contact from '../../models/Contact';
import Project from '../../models/Project';
import { computeHireBill } from './hireBillService';
import { generateDocumentNumber } from '../../utils/journalNumberGenerator';
import { postJournal, reverseJournal, PostingLine } from '../../utils/glPosting';
import { hasAnyPermission } from '../../utils/effectivePermissions';
import { logger } from '../../utils/logger';
import {
  PLANT_PERMISSIONS, PlantError, daysInclusive, fail, inTransaction, isDay, isId, pageParams, postingDate,
  projectScope, readAmount, readText, sendPage, today
} from './plantHelpers';

const MAX_PERIOD_DAYS = 366;

interface BillRequest {
  vendor: string;
  equipment: string;
  periodFrom: string;
  periodTo: string;
  billDate: string;
  gstRate?: number;
  vendorInvoiceNumber: string;
  vendorInvoiceDate?: string;
  notes: string;
}

const readBillRequest = (body: any): BillRequest => {
  if (!isId(body.vendor)) throw new PlantError(400, 'Choose a vendor');
  if (!isId(body.equipment)) throw new PlantError(400, 'Choose a machine');
  if (!isDay(body.periodFrom) || !isDay(body.periodTo)) throw new PlantError(400, 'The bill period needs from and to dates (YYYY-MM-DD)');
  if (body.periodTo < body.periodFrom) throw new PlantError(400, 'The period ends before it starts');
  if (body.periodTo > today()) throw new PlantError(400, 'The period cannot run past today');
  if (daysInclusive(body.periodFrom, body.periodTo) > MAX_PERIOD_DAYS) throw new PlantError(400, 'A bill period can be at most a year');
  const billDate = body.billDate || today();
  if (!isDay(billDate)) throw new PlantError(400, 'bill date must be YYYY-MM-DD');
  if (body.vendorInvoiceDate && !isDay(body.vendorInvoiceDate)) throw new PlantError(400, 'vendor invoice date must be YYYY-MM-DD');
  const { value: gstRate, error } = readAmount(body.gstRate, 'GST rate', 28);
  if (error) throw new PlantError(400, error);
  return {
    vendor: body.vendor,
    equipment: body.equipment,
    periodFrom: body.periodFrom,
    periodTo: body.periodTo,
    billDate,
    gstRate,
    vendorInvoiceNumber: readText(body.vendorInvoiceNumber, 60),
    vendorInvoiceDate: body.vendorInvoiceDate || undefined,
    notes: readText(body.notes, 1000)
  };
};

const loadHiredEquipment = async (request: BillRequest, session?: ClientSession) => {
  const equipment = await Equipment.findById(request.equipment).session(session || null);
  if (!equipment) throw new PlantError(404, 'Equipment not found');
  if (equipment.ownership !== 'hired') throw new PlantError(400, `${equipment.code} is owned, not hired`);
  if (String(equipment.hire?.vendor) !== request.vendor) throw new PlantError(400, `${equipment.code} is not hired from this vendor`);
  const vendor = await Contact.findOne({ _id: request.vendor, isVendor: true }).select('name company').session(session || null).lean();
  if (!vendor) throw new PlantError(404, 'Vendor not found');
  return { equipment, vendor };
};

// Two live bills for one machine may not cover the same days, or the minimum would be billed twice.
const assertNoOverlappingBill = async (request: BillRequest, session?: ClientSession) => {
  const clash = await HireBill.findOne({
    equipment: request.equipment,
    status: { $ne: 'cancelled' },
    periodFrom: { $lte: request.periodTo },
    periodTo: { $gte: request.periodFrom }
  })
    .select('billNumber periodFrom periodTo')
    .session(session || null)
    .lean();
  if (clash) throw new PlantError(409, `${clash.billNumber} already covers ${clash.periodFrom} to ${clash.periodTo}`);
};

/** Users without equipment.manage / approve see only bills charging their projects. */
const billScope = async (user: any) => {
  if (await hasAnyPermission(user, [PLANT_PERMISSIONS.MANAGE, PLANT_PERMISSIONS.APPROVE])) return null;
  return projectScope(user);
};

export const listHireBills = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = pageParams(req);
    const filter: Record<string, unknown> = {};
    const scope = await billScope(req.user);
    if (scope) filter['lines.project'] = { $in: scope };
    const { status, vendor, equipment, from, to } = req.query;
    if (status) {
      if (!['draft', 'posted', 'cancelled'].includes(String(status))) return res.status(400).json({ success: false, message: 'Unknown status' });
      filter.status = status;
    }
    for (const [field, value] of [['vendor', vendor], ['equipment', equipment]] as const) {
      if (!value) continue;
      if (!isId(value)) return res.status(400).json({ success: false, message: `Invalid ${field} id` });
      filter[field] = value;
    }
    if (from || to) {
      if ((from && !isDay(from)) || (to && !isDay(to))) return res.status(400).json({ success: false, message: 'Dates must be YYYY-MM-DD' });
      filter.billDate = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
    }
    const [items, total] = await Promise.all([
      HireBill.find(filter)
        .select('-logs')
        .populate('vendor', 'name company')
        .populate('equipment', 'code name')
        .populate('lines.project', 'name')
        .sort({ billDate: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      HireBill.countDocuments(filter)
    ]);
    sendPage(res, items, total, page, limit);
  } catch (error) {
    fail(res, error, 'Error fetching hire bills');
  }
};

export const getHireBill = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid bill id' });
    const bill = await HireBill.findById(req.params.id)
      .populate('vendor', 'name company')
      .populate('equipment', 'code name meterType')
      .populate('lines.project', 'name')
      .populate('createdBy', 'name email')
      .populate('postedBy', 'name email')
      .populate('cancelledBy', 'name email')
      .populate('journalEntry', 'entryNumber')
      .populate('reversalEntry', 'entryNumber')
      .lean();
    if (!bill) return res.status(404).json({ success: false, message: 'Hire bill not found' });
    const scope = await billScope(req.user);
    if (scope && !bill.lines.some(line => scope.some(id => id.equals((line.project as any)?._id || line.project)))) {
      return res.status(403).json({ success: false, message: 'You do not have access to this hire bill' });
    }
    // Bounded by the period cap: at most one log per day
    const logs = await EquipmentLog.find({ _id: { $in: bill.logs } })
      .select('date project workingHours idleHours breakdownHours meterStart meterEnd')
      .populate('project', 'name')
      .sort({ date: 1 })
      .lean();
    res.json({ success: true, data: { ...bill, logs } });
  } catch (error) {
    fail(res, error, 'Error fetching the hire bill', { billId: req.params.id });
  }
};

// Shows what a bill would charge without saving or reserving anything.
export const previewHireBill = async (req: Request, res: Response) => {
  try {
    const request = readBillRequest(req.body || {});
    const { equipment } = await loadHiredEquipment(request);
    await assertNoOverlappingBill(request);
    const computed = await computeHireBill(equipment, request.periodFrom, request.periodTo, request.gstRate);
    const { logIds, lines, ...rest } = computed;
    const projects = await Project.find({ _id: { $in: lines.map(line => line.project) } }).select('name').lean();
    const names = new Map(projects.map(project => [String(project._id), project.name]));
    const named = lines.map(line => ({ ...line, project: { _id: line.project, name: names.get(String(line.project)) } }));
    res.json({ success: true, data: { ...rest, lines: named, logCount: logIds.length } });
  } catch (error) {
    fail(res, error, 'Error working out the hire bill');
  }
};

// Saves a draft and reserves its logs, so no other bill can include them.
export const createHireBill = async (req: Request, res: Response) => {
  try {
    const request = readBillRequest(req.body || {});
    const bill = await inTransaction(async session => {
      const { equipment } = await loadHiredEquipment(request, session);
      // Writing the machine first serialises concurrent bills for it
      await Equipment.updateOne({ _id: equipment._id }, { $set: { updatedAt: new Date() } }, { session, timestamps: false });
      await assertNoOverlappingBill(request, session);
      const computed = await computeHireBill(equipment, request.periodFrom, request.periodTo, request.gstRate, session);
      const billNumber = await generateDocumentNumber('HIRE', session);
      const [created] = await HireBill.create(
        [{
          billNumber,
          vendor: request.vendor,
          equipment: equipment._id,
          periodFrom: request.periodFrom,
          periodTo: request.periodTo,
          billDate: request.billDate,
          vendorInvoiceNumber: request.vendorInvoiceNumber,
          vendorInvoiceDate: request.vendorInvoiceDate,
          rateBasis: computed.rateBasis,
          rate: computed.rate,
          minimumBilling: computed.minimumBilling,
          lines: computed.lines,
          logs: computed.logIds,
          taxableAmount: computed.taxableAmount,
          gstRate: computed.gstRate,
          supplyType: computed.supplyType,
          companyState: computed.companyState,
          vendorState: computed.vendorState,
          cgst: computed.cgst,
          sgst: computed.sgst,
          igst: computed.igst,
          totalAmount: computed.totalAmount,
          status: 'draft',
          notes: request.notes,
          createdBy: req.user!._id
        }],
        { session }
      );
      if (computed.logIds.length > 0) {
        const reserved = await EquipmentLog.updateMany(
          { _id: { $in: computed.logIds }, status: 'approved', hireBill: null },
          { $set: { hireBill: created._id } },
          { session }
        );
        if (reserved.modifiedCount !== computed.logIds.length) {
          throw new PlantError(409, 'Some logs were billed or reopened meanwhile; try again');
        }
      }
      return created;
    });
    logger.info('Hire bill drafted', { userId: String(req.user!._id), billId: String(bill._id), billNumber: bill.billNumber, total: bill.totalAmount });
    res.status(201).json({ success: true, data: bill });
  } catch (error) {
    fail(res, error, 'Error creating the hire bill');
  }
};

/**
 * Posts a draft: Dr Plant and Machinery Hire per project line, Dr Input CGST + SGST (intra-state)
 * or Input IGST (inter-state), Cr Accounts Payable for the bill total.
 */
export const postHireBill = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid bill id' });
    const bill = await inTransaction(async session => {
      const draft = await HireBill.findOne({ _id: req.params.id, status: 'draft' }).session(session);
      if (!draft) throw new PlantError(409, 'Only draft bills can be posted');
      const [equipment, vendor] = await Promise.all([
        Equipment.findById(draft.equipment).select('code').session(session).lean(),
        Contact.findById(draft.vendor).select('name').session(session).lean()
      ]);
      const label = `${equipment?.code || 'Equipment'} hire ${draft.periodFrom} to ${draft.periodTo}`;
      const lines: PostingLine[] = draft.lines.map(line => ({ account: 'PLANT_HIRE', debit: line.amount, project: line.project, description: label }));
      if (draft.cgst > 0) lines.push({ account: 'INPUT_CGST', debit: draft.cgst, description: `CGST on ${draft.billNumber}` });
      if (draft.sgst > 0) lines.push({ account: 'INPUT_SGST', debit: draft.sgst, description: `SGST on ${draft.billNumber}` });
      if (draft.igst > 0) lines.push({ account: 'INPUT_IGST', debit: draft.igst, description: `IGST on ${draft.billNumber}` });
      lines.push({ account: 'PAYABLES', credit: draft.totalAmount, description: `${vendor?.name || 'Vendor'}${draft.vendorInvoiceNumber ? ` inv ${draft.vendorInvoiceNumber}` : ''}` });

      const entry = await postJournal({
        date: postingDate(draft.billDate),
        description: `Plant hire bill ${draft.billNumber}: ${label}`,
        reference: draft.vendorInvoiceNumber ? `${draft.billNumber} / ${draft.vendorInvoiceNumber}` : draft.billNumber,
        sourceType: 'INVOICE',
        sourceId: draft._id as any,
        createdBy: req.user!._id as any,
        session,
        lines
      });
      draft.set({ status: 'posted', journalEntry: entry._id, postedBy: req.user!._id, postedAt: new Date() });
      await draft.save({ session });
      return draft;
    });
    logger.info('Hire bill posted', { userId: String(req.user!._id), billId: req.params.id, journalEntry: String(bill.journalEntry) });
    res.json({ success: true, data: bill });
  } catch (error) {
    fail(res, error, 'Error posting the hire bill', { billId: req.params.id });
  }
};

// Cancels a draft or a posted bill (reversing its journal) and frees its logs for billing again.
export const cancelHireBill = async (req: Request, res: Response) => {
  try {
    if (!isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid bill id' });
    const reason = readText(req.body?.reason, 300);
    if (!reason) return res.status(400).json({ success: false, message: 'Give a reason for cancelling the bill' });
    const bill = await inTransaction(async session => {
      const current = await HireBill.findOne({ _id: req.params.id, status: { $in: ['draft', 'posted'] } }).session(session);
      if (!current) throw new PlantError(409, 'Only draft or posted bills can be cancelled');
      if (current.status === 'posted' && current.journalEntry) {
        const reversal = await reverseJournal(current.journalEntry, req.user!._id as any, `Hire bill ${current.billNumber} cancelled: ${reason}`, session);
        current.reversalEntry = reversal._id;
      }
      current.set({ status: 'cancelled', cancelledBy: req.user!._id, cancelledAt: new Date(), cancelReason: reason });
      await current.save({ session });
      await EquipmentLog.updateMany({ hireBill: current._id }, { $set: { hireBill: null } }, { session });
      return current;
    });
    logger.info('Hire bill cancelled', { userId: String(req.user!._id), billId: req.params.id });
    res.json({ success: true, data: bill });
  } catch (error) {
    fail(res, error, 'Error cancelling the hire bill', { billId: req.params.id });
  }
};
