import { Request, Response } from 'express';
import { Types } from 'mongoose';
import RequestForQuotation, { RFQ_STATUSES } from './RequestForQuotation';
import PurchaseOrder from './PurchaseOrder';
import InventoryStore from '../stores/InventoryStore';
import MaterialRequest from '../../../models/MaterialRequest';
import Contact from '../../../models/Contact';
import Project from '../../../models/Project';
import { compareQuotes } from './comparison';
import {
  buildPoLines, loadVendor, readGstRate, readVendorTax, requireCompanyStateCode, totalsOf, vendorDisplayName
} from './purchaseOrderService';
import { loadItems } from '../stock/documentHelpers';
import { assertProjectAccess, inTransaction, projectFilter, projectScope } from '../shared/access';
import { taxTypeFor } from '../shared/gst';
import {
  badRequest, conflict, handler, lineArray, nonNegativeNumber, notFound, objectId, optionalDate, optionalObjectId,
  pagination, paramId, positiveNumber, queryEnum, queryId, searchRegex, text
} from '../shared/http';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { logger } from '../../../utils/logger';

const VIEW_ALL = ['procurement.manage', 'procurement.approve'];

const POPULATE = [
  { path: 'project', select: 'name jobNumber' },
  { path: 'deliveryStore', select: 'name code' },
  { path: 'lines.item', select: 'code name unit gstRate' },
  { path: 'lines.materialRequest', select: 'items status createdAt' },
  { path: 'vendors', select: 'name company' },
  { path: 'quotes.vendor', select: 'name company' },
  { path: 'quotes.recordedBy', select: 'name' },
  { path: 'awardedVendor', select: 'name company' },
  { path: 'purchaseOrder', select: 'poNumber status' },
  { path: 'createdBy', select: 'name email' }
];

const readVendors = async (raw: unknown): Promise<Types.ObjectId[]> => {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 30) throw badRequest('vendors must be a list of up to 30 vendors');
  const ids = Array.from(new Set(raw.map((v, i) => String(objectId(v, `vendor ${i + 1}`)))));
  const count = await Contact.countDocuments({ _id: { $in: ids }, isVendor: true });
  if (count !== ids.length) throw badRequest('Every vendor must be a contact marked as a vendor');
  return ids.map(id => new Types.ObjectId(id));
};

/** RFQ lines, each optionally tied to a line of an approved material request. */
const readLines = async (raw: unknown) => {
  const lines = lineArray(raw, 'lines').map((line, i) => ({
    item: objectId(line.item, `line ${i + 1} item`),
    quantity: positiveNumber(line.quantity, `line ${i + 1} quantity`),
    materialRequest: optionalObjectId(line.materialRequest, `line ${i + 1} material request`),
    mrLine: line.mrLine === undefined || line.mrLine === null || line.mrLine === '' ? undefined : Number(line.mrLine),
    remarks: text(line.remarks, `line ${i + 1} remarks`, 200)
  }));
  await loadItems(lines.map(l => l.item));
  const mrIds = Array.from(new Set(lines.filter(l => l.materialRequest).map(l => String(l.materialRequest))));
  if (mrIds.length) {
    const requests = await MaterialRequest.find({ _id: { $in: mrIds } }).select('status items').lean();
    const byId = new Map(requests.map(r => [String(r._id), r]));
    lines.forEach((line, i) => {
      if (!line.materialRequest) return;
      const request = byId.get(String(line.materialRequest));
      if (!request) throw badRequest(`Line ${i + 1}: material request not found`);
      if (request.status !== 'approved') throw badRequest(`Line ${i + 1}: only approved material requests can be sourced`);
      if (line.mrLine !== undefined && (!Number.isInteger(line.mrLine) || line.mrLine < 0 || line.mrLine >= request.items.length)) {
        throw badRequest(`Line ${i + 1}: the material request has no such line`);
      }
    });
  }
  return lines;
};

const readHeader = async (req: Request) => {
  const body = req.body || {};
  const project = optionalObjectId(body.project, 'project');
  if (project) {
    if (!(await Project.exists({ _id: project }))) throw badRequest('Project not found');
    await assertProjectAccess(req.user, project, VIEW_ALL);
  }
  const deliveryStore = optionalObjectId(body.deliveryStore, 'deliveryStore');
  if (deliveryStore && !(await InventoryStore.exists({ _id: deliveryStore, active: true }))) throw badRequest('Delivery store not found or inactive');
  return {
    title: text(body.title, 'title', 150),
    project: project ?? null,
    deliveryStore: deliveryStore ?? null,
    requiredBy: optionalDate(body.requiredBy, 'requiredBy') ?? null,
    terms: text(body.terms, 'terms', 2000) ?? ''
  };
};

const loadForUser = async (req: Request) => {
  const rfq = await RequestForQuotation.findById(paramId(req, 'RFQ'));
  if (!rfq) throw notFound('RFQ');
  await assertProjectAccess(req.user, rfq.project, VIEW_ALL);
  return rfq;
};

/** The comparison grid for an RFQ document (plain or populated). */
const comparisonOf = (rfq: any) =>
  compareQuotes(
    rfq.lines.map((l: any) => ({ lineId: String(l._id), quantity: l.quantity })),
    rfq.quotes.map((q: any) => ({
      vendorId: String(q.vendor?._id ?? q.vendor),
      lines: q.lines.map((l: any) => ({ lineId: String(l.line), rate: l.rate, gstRate: l.gstRate }))
    }))
  );

export const listRfqs = handler('list RFQs', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const scope = await projectScope(req.user, VIEW_ALL);
  const conditions: Record<string, unknown>[] = [projectFilter(scope, 'project', true)];
  const status = queryEnum(req, 'status', RFQ_STATUSES);
  if (status) conditions.push({ status });
  const project = queryId(req, 'project');
  if (project) conditions.push({ project });
  const q = searchRegex(req.query.q);
  if (q) conditions.push({ $or: [{ rfqNumber: q }, { title: q }] });
  const filter = { $and: conditions };
  const [rows, total] = await Promise.all([
    RequestForQuotation.find(filter)
      .select('rfqNumber title project deliveryStore requiredBy status vendors quotes.vendor lines.item awardedVendor purchaseOrder createdAt')
      .populate([POPULATE[0], POPULATE[1], { path: 'awardedVendor', select: 'name company' }, { path: 'purchaseOrder', select: 'poNumber status' }])
      .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    RequestForQuotation.countDocuments(filter)
  ]);
  res.json({
    success: true,
    data: rows.map(r => ({ ...r, lineCount: r.lines.length, vendorCount: r.vendors.length, quoteCount: r.quotes.length, lines: undefined, quotes: undefined })),
    pagination: { page, limit, total }
  });
});

export const getRfq = handler('load the RFQ', async (req: Request, res: Response) => {
  const rfq = await RequestForQuotation.findById(paramId(req, 'RFQ')).populate(POPULATE).lean();
  if (!rfq) throw notFound('RFQ');
  await assertProjectAccess(req.user, (rfq.project as any)?._id, VIEW_ALL);
  res.json({ success: true, data: { ...rfq, comparison: comparisonOf(rfq) } });
});

export const createRfq = handler('create the RFQ', async (req: Request, res: Response) => {
  const header = await readHeader(req);
  const lines = await readLines(req.body?.lines);
  const vendors = await readVendors(req.body?.vendors);
  const rfq = await inTransaction(async session => {
    const rfqNumber = await generateDocumentNumber('RFQ', session);
    const [created] = await RequestForQuotation.create([{
      ...header, rfqNumber, lines, vendors, status: 'draft', createdBy: req.user._id, updatedBy: req.user._id
    }], { session });
    return created;
  });
  logger.info('RFQ created', { userId: String(req.user._id), rfqId: String(rfq._id) });
  res.status(201).json({ success: true, data: rfq });
});

/** Edit header and vendors while open; lines only until a quote is recorded. Vendors who quoted stay. */
export const updateRfq = handler('update the RFQ', async (req: Request, res: Response) => {
  const rfq = await loadForUser(req);
  if (!['draft', 'sent', 'quoted'].includes(rfq.status)) throw conflict(`An RFQ that is ${rfq.status} cannot be edited`);
  const header = await readHeader(req);
  const update: Record<string, unknown> = { ...header, updatedBy: req.user._id };
  if (req.body?.lines !== undefined) {
    if (rfq.quotes.length) throw conflict('Lines cannot change once quotes are recorded');
    update.lines = await readLines(req.body.lines);
  }
  if (req.body?.vendors !== undefined) {
    const vendors = await readVendors(req.body.vendors);
    const quoted = rfq.quotes.map(q => String(q.vendor));
    if (quoted.some(v => !vendors.some(id => String(id) === v))) throw conflict('A vendor who has quoted cannot be removed');
    update.vendors = vendors;
  }
  rfq.set(update);
  await rfq.save();
  logger.info('RFQ updated', { userId: String(req.user._id), rfqId: String(rfq._id) });
  res.json({ success: true, data: rfq });
});

export const sendRfq = handler('mark the RFQ sent', async (req: Request, res: Response) => {
  const rfq = await loadForUser(req);
  if (rfq.status !== 'draft') throw conflict('Only a draft RFQ can be marked sent');
  if (!rfq.vendors.length) throw badRequest('Add at least one vendor first');
  rfq.set({ status: 'sent', sentAt: new Date(), updatedBy: req.user._id });
  await rfq.save();
  res.json({ success: true, data: rfq });
});

/** Record (or replace) one vendor's quote. */
export const recordQuote = handler('record the quote', async (req: Request, res: Response) => {
  const rfq = await loadForUser(req);
  if (!['draft', 'sent', 'quoted'].includes(rfq.status)) throw conflict(`Quotes cannot be recorded on an RFQ that is ${rfq.status}`);
  const body = req.body || {};
  const vendor = objectId(body.vendor, 'vendor');
  if (!rfq.vendors.some(v => String(v) === String(vendor))) throw badRequest('This vendor is not on the RFQ; add them first');
  const lineIds = new Set(rfq.lines.map(l => String(l._id)));
  const lines = lineArray(body.lines, 'lines').map((line, i) => {
    const id = objectId(line.line, `quote line ${i + 1}`);
    if (!lineIds.has(String(id))) throw badRequest(`Quote line ${i + 1} is not a line of this RFQ`);
    return { line: id, rate: positiveNumber(line.rate, `quote line ${i + 1} rate`), gstRate: readGstRate(line.gstRate, `quote line ${i + 1} GST rate`) ?? 0 };
  });
  if (new Set(lines.map(l => String(l.line))).size !== lines.length) throw badRequest('Each RFQ line may be quoted only once');
  const deliveryDays = body.deliveryDays === undefined || body.deliveryDays === '' || body.deliveryDays === null
    ? undefined : Math.round(nonNegativeNumber(body.deliveryDays, 'deliveryDays', 365));
  const quote = {
    vendor, lines, deliveryDays,
    paymentTerms: text(body.paymentTerms, 'paymentTerms', 200),
    validUntil: optionalDate(body.validUntil, 'validUntil'),
    remarks: text(body.remarks, 'remarks', 500),
    recordedBy: req.user._id,
    recordedAt: new Date()
  };
  const previous = rfq.quotes.findIndex(q => String(q.vendor) === String(vendor));
  if (previous >= 0) rfq.quotes.splice(previous, 1);
  rfq.quotes.push(quote as any);
  rfq.set({ status: 'quoted', updatedBy: req.user._id });
  await rfq.save();
  logger.info('RFQ quote recorded', { userId: String(req.user._id), rfqId: String(rfq._id) });
  res.json({ success: true, data: rfq });
});

export const deleteQuote = handler('remove the quote', async (req: Request, res: Response) => {
  const rfq = await loadForUser(req);
  if (!['sent', 'quoted'].includes(rfq.status)) throw conflict(`Quotes cannot be removed from an RFQ that is ${rfq.status}`);
  const index = rfq.quotes.findIndex(q => String(q._id) === req.params.quoteId);
  if (index < 0) throw notFound('Quote');
  rfq.quotes.splice(index, 1);
  rfq.set({ status: rfq.quotes.length ? 'quoted' : 'sent', updatedBy: req.user._id });
  await rfq.save();
  res.json({ success: true, data: rfq });
});

/**
 * Award the RFQ to one vendor and raise a draft PO from that vendor's quote (the lines they
 * quoted, at their rates and GST). The PO goes through the normal submit and approve steps.
 */
export const awardRfq = handler('award the RFQ', async (req: Request, res: Response) => {
  const rfqId = paramId(req, 'RFQ');
  const body = req.body || {};
  const vendorId = objectId(body.vendor, 'vendor');
  const vendor = await loadVendor(vendorId);
  const vendorTax = readVendorTax(body);
  const companyStateCode = await requireCompanyStateCode();
  const taxType = taxTypeFor(companyStateCode, vendorTax.vendorStateCode);
  const existing = await RequestForQuotation.findById(rfqId).lean();
  if (!existing) throw notFound('RFQ');
  await assertProjectAccess(req.user, existing.project, VIEW_ALL);
  const storeId = optionalObjectId(body.deliveryStore, 'deliveryStore') ?? existing.deliveryStore;
  if (!storeId) throw badRequest('Choose the store the goods are to be delivered to');
  const store = await InventoryStore.findById(storeId).lean();
  if (!store || !store.active) throw badRequest('Delivery store not found or inactive');
  const items = await loadItems(existing.lines.map(l => l.item));
  const expectedDelivery = optionalDate(body.expectedDelivery, 'expectedDelivery') ?? existing.requiredBy;
  const paymentTerms = text(body.paymentTerms, 'paymentTerms', 300);

  const result = await inTransaction(async session => {
    const rfq = await RequestForQuotation.findById(rfqId).session(session);
    if (!rfq) throw notFound('RFQ');
    if (rfq.status === 'awarded') {
      const current = rfq.purchaseOrder ? await PurchaseOrder.findById(rfq.purchaseOrder).select('status').session(session).lean() : null;
      if (current && current.status !== 'cancelled') throw conflict('This RFQ is already awarded; cancel its purchase order to re-award');
    } else if (!['sent', 'quoted'].includes(rfq.status)) {
      throw conflict(`An RFQ that is ${rfq.status} cannot be awarded`);
    }
    const quote = rfq.quotes.find(q => String(q.vendor) === String(vendorId));
    if (!quote || !quote.lines.length) throw badRequest('This vendor has not quoted on the RFQ');

    const inputs = quote.lines.map(quoted => {
      const line = rfq.lines.find(l => String(l._id) === String(quoted.line))!;
      return { item: line.item, quantity: line.quantity, rate: quoted.rate, gstRate: quoted.gstRate, rfqLine: line._id, materialRequest: line.materialRequest };
    });
    const lines = buildPoLines(inputs, items, taxType);
    const poNumber = await generateDocumentNumber('PO', session);
    const [po] = await PurchaseOrder.create([{
      poNumber,
      poDate: new Date(),
      vendor: vendorId,
      vendorName: vendorDisplayName(vendor),
      ...vendorTax,
      companyStateCode,
      taxType,
      project: rfq.project ?? store.project,
      deliveryStore: store._id,
      expectedDelivery,
      rfq: rfq._id,
      lines,
      ...totalsOf(lines),
      paymentTerms: paymentTerms ?? quote.paymentTerms,
      terms: rfq.terms || undefined,
      status: 'draft',
      createdBy: req.user._id,
      updatedBy: req.user._id
    }], { session });
    rfq.set({ status: 'awarded', awardedVendor: vendorId, awardedBy: req.user._id, awardedAt: new Date(), purchaseOrder: po._id, updatedBy: req.user._id });
    await rfq.save({ session });
    return { rfq, po };
  });

  logger.info('RFQ awarded', { userId: String(req.user._id), rfqId: String(rfqId), poId: String(result.po._id) });
  res.json({ success: true, data: { rfq: result.rfq, purchaseOrder: result.po } });
});

export const cancelRfq = handler('cancel the RFQ', async (req: Request, res: Response) => {
  const rfq = await loadForUser(req);
  if (!['draft', 'sent', 'quoted'].includes(rfq.status)) throw conflict(`An RFQ that is ${rfq.status} cannot be cancelled`);
  rfq.set({ status: 'cancelled', updatedBy: req.user._id });
  await rfq.save();
  res.json({ success: true, data: rfq });
});
