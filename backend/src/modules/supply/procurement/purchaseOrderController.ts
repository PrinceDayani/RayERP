import { Request, Response } from 'express';
import { Types } from 'mongoose';
import PurchaseOrder, { PO_STATUSES } from './PurchaseOrder';
import GoodsReceipt from './GoodsReceipt';
import InventoryStore from '../stores/InventoryStore';
import Project from '../../../models/Project';
import Contact from '../../../models/Contact';
import {
  buildPoLines, companyTaxState, loadVendor, readPoLines, readVendorTax, requireCompanyStateCode, totalsOf, vendorDisplayName
} from './purchaseOrderService';
import { loadItems } from '../stock/documentHelpers';
import { assertProjectAccess, inTransaction, projectFilter, projectScope } from '../shared/access';
import { stateFromText, stateName, taxTypeFor } from '../shared/gst';
import {
  badRequest, businessDate, conflict, forbidden, handler, notFound, objectId, optionalDate, optionalObjectId,
  pagination, paramId, queryId, sameId, searchRegex, text
} from '../shared/http';
import { getOrganizationSettings } from '../../organization/profile/profileService';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { isAdmin } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';

const VIEW_ALL = ['procurement.manage', 'procurement.approve'];

const POPULATE = [
  { path: 'vendor', select: 'name company' },
  { path: 'project', select: 'name jobNumber' },
  { path: 'deliveryStore', select: 'name code address project storekeeper' },
  { path: 'rfq', select: 'rfqNumber' },
  { path: 'lines.item', select: 'code name unit' },
  { path: 'createdBy', select: 'name email' },
  { path: 'submittedBy', select: 'name email' },
  { path: 'approvedBy', select: 'name email' },
  { path: 'closedBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' }
];

/** Validated header and lines of a draft PO, priced and taxed. */
const readDraft = async (req: Request) => {
  const body = req.body || {};
  const vendorId = objectId(body.vendor, 'vendor');
  const vendor = await loadVendor(vendorId);
  const vendorTax = readVendorTax(body);
  const companyStateCode = await requireCompanyStateCode();
  const taxType = taxTypeFor(companyStateCode, vendorTax.vendorStateCode);

  const store = await InventoryStore.findById(objectId(body.deliveryStore, 'deliveryStore')).lean();
  if (!store) throw badRequest('Delivery store not found');
  if (!store.active) throw badRequest(`${store.name} is inactive`);
  const project = optionalObjectId(body.project, 'project') ?? (store.project as Types.ObjectId | undefined);
  if (project) {
    if (!(await Project.exists({ _id: project }))) throw badRequest('Project not found');
    await assertProjectAccess(req.user, project, VIEW_ALL);
  }

  const inputs = readPoLines(body.lines);
  const items = await loadItems(inputs.map(l => l.item));
  const lines = buildPoLines(inputs, items, taxType);
  return {
    vendor: vendorId,
    vendorName: vendorDisplayName(vendor),
    ...vendorTax,
    companyStateCode,
    taxType,
    project,
    deliveryStore: store._id,
    poDate: businessDate(body.poDate, 'poDate')!,
    expectedDelivery: optionalDate(body.expectedDelivery, 'expectedDelivery'),
    paymentTerms: text(body.paymentTerms, 'paymentTerms', 300),
    terms: text(body.terms, 'terms', 4000),
    notes: text(body.notes, 'notes', 1000),
    lines,
    ...totalsOf(lines)
  };
};

const loadForUser = async (req: Request) => {
  const po = await PurchaseOrder.findById(paramId(req, 'Purchase order'));
  if (!po) throw notFound('Purchase order');
  await assertProjectAccess(req.user, po.project, VIEW_ALL);
  return po;
};

const requireStatus = (status: string, allowed: string[], action: string) => {
  if (!allowed.includes(status)) throw conflict(`Cannot ${action} a purchase order that is ${status.replace('_', ' ')}`);
};

export const listPurchaseOrders = handler('list purchase orders', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const scope = await projectScope(req.user, VIEW_ALL);
  const conditions: Record<string, unknown>[] = [projectFilter(scope, 'project', true)];
  const statusParam = typeof req.query.status === 'string' ? req.query.status : '';
  if (statusParam) {
    const statuses = statusParam.split(',');
    if (statuses.some(s => !(PO_STATUSES as readonly string[]).includes(s))) throw badRequest('Invalid status');
    conditions.push({ status: { $in: statuses } });
  }
  const vendor = queryId(req, 'vendor');
  if (vendor) conditions.push({ vendor });
  const project = queryId(req, 'project');
  if (project) conditions.push({ project });
  const store = queryId(req, 'store');
  if (store) conditions.push({ deliveryStore: store });
  const q = searchRegex(req.query.q);
  if (q) conditions.push({ $or: [{ poNumber: q }, { vendorName: q }] });
  const filter = { $and: conditions };
  const [rows, total] = await Promise.all([
    PurchaseOrder.find(filter)
      .select('-terms -notes')
      .populate(POPULATE.slice(0, 5))
      .sort({ poDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    PurchaseOrder.countDocuments(filter)
  ]);
  res.json({ success: true, data: rows, pagination: { page, limit, total } });
});

/** One PO with its GRNs and the company identity for the printed copy. */
export const getPurchaseOrder = handler('load the purchase order', async (req: Request, res: Response) => {
  const po = await PurchaseOrder.findById(paramId(req, 'Purchase order')).populate(POPULATE).lean();
  if (!po) throw notFound('Purchase order');
  await assertProjectAccess(req.user, (po.project as any)?._id, VIEW_ALL);
  const [grns, settings] = await Promise.all([
    GoodsReceipt.find({ purchaseOrder: po._id }).select('grnNumber receiptDate status grandTotal').sort({ createdAt: -1 }).lean(),
    getOrganizationSettings()
  ]);
  const company = {
    name: settings.companyName,
    legalName: settings.legalName || '',
    address: settings.address || {},
    gstin: settings.gstin || '',
    phone: settings.phone || '',
    email: settings.email || ''
  };
  res.json({ success: true, data: { ...po, grns, company } });
});

export const createPurchaseOrder = handler('create the purchase order', async (req: Request, res: Response) => {
  const draft = await readDraft(req);
  // RFQ links are set only by awarding an RFQ, never taken from the request
  const lines = draft.lines.map(line => ({ ...line, rfqLine: undefined, materialRequest: undefined }));
  const po = await inTransaction(async session => {
    const poNumber = await generateDocumentNumber('PO', session);
    const [created] = await PurchaseOrder.create([{ ...draft, lines, poNumber, status: 'draft', createdBy: req.user._id, updatedBy: req.user._id }], { session });
    return created;
  });
  logger.info('Purchase order created', { userId: String(req.user._id), poId: String(po._id) });
  res.status(201).json({ success: true, data: po });
});

export const updatePurchaseOrder = handler('update the purchase order', async (req: Request, res: Response) => {
  const po = await loadForUser(req);
  requireStatus(po.status, ['draft'], 'edit');
  const draft = await readDraft(req);
  // Keep a line's RFQ link only when it points at a line this PO already carried from its RFQ
  const links = new Map(po.lines.filter(l => l.rfqLine).map(l => [String(l.rfqLine), l.materialRequest]));
  const lines = draft.lines.map(line => {
    const key = line.rfqLine ? String(line.rfqLine) : '';
    return links.has(key) ? { ...line, materialRequest: links.get(key) } : { ...line, rfqLine: undefined, materialRequest: undefined };
  });
  po.set({ ...draft, lines, rfq: po.rfq, updatedBy: req.user._id });
  await po.save();
  logger.info('Purchase order updated', { userId: String(req.user._id), poId: String(po._id) });
  res.json({ success: true, data: po });
});

export const submitPurchaseOrder = handler('submit the purchase order', async (req: Request, res: Response) => {
  const po = await loadForUser(req);
  requireStatus(po.status, ['draft'], 'submit');
  if (!(po.grandTotal > 0)) throw badRequest('A purchase order needs at least one priced line');
  po.set({ status: 'submitted', submittedBy: req.user._id, submittedAt: new Date(), returnNote: undefined, updatedBy: req.user._id });
  await po.save();
  logger.info('Purchase order submitted', { userId: String(req.user._id), poId: String(po._id) });
  res.json({ success: true, data: po });
});

/** Approval needs procurement.approve; the creator may not approve their own PO unless Root or an administrator. */
export const approvePurchaseOrder = handler('approve the purchase order', async (req: Request, res: Response) => {
  const po = await loadForUser(req);
  requireStatus(po.status, ['submitted'], 'approve');
  if (sameId(po.createdBy, req.user._id) && !(await isAdmin(req.user))) {
    throw forbidden('You cannot approve a purchase order you created');
  }
  po.set({ status: 'approved', approvedBy: req.user._id, approvedAt: new Date(), updatedBy: req.user._id });
  await po.save();
  logger.info('Purchase order approved', { userId: String(req.user._id), poId: String(po._id) });
  res.json({ success: true, data: po });
});

/** Send a submitted PO back to draft with a note. */
export const returnPurchaseOrder = handler('return the purchase order', async (req: Request, res: Response) => {
  const po = await loadForUser(req);
  requireStatus(po.status, ['submitted'], 'return');
  const note = text(req.body?.note, 'note', 500, true);
  po.set({ status: 'draft', returnNote: note, submittedBy: undefined, submittedAt: undefined, updatedBy: req.user._id });
  await po.save();
  logger.info('Purchase order returned for changes', { userId: String(req.user._id), poId: String(po._id) });
  res.json({ success: true, data: po });
});

export const cancelPurchaseOrder = handler('cancel the purchase order', async (req: Request, res: Response) => {
  const po = await loadForUser(req);
  requireStatus(po.status, ['draft', 'submitted', 'approved'], 'cancel');
  if (await GoodsReceipt.exists({ purchaseOrder: po._id, status: 'posted' })) throw conflict('Goods have been received against this PO; close it instead');
  const reason = text(req.body?.reason, 'reason', 300, true);
  po.set({ status: 'cancelled', cancelledBy: req.user._id, cancelledAt: new Date(), cancelReason: reason, updatedBy: req.user._id });
  await po.save();
  logger.info('Purchase order cancelled', { userId: String(req.user._id), poId: String(po._id) });
  res.json({ success: true, data: po });
});

/** Short-close: no further receipts against this PO. */
export const closePurchaseOrder = handler('close the purchase order', async (req: Request, res: Response) => {
  const po = await loadForUser(req);
  requireStatus(po.status, ['approved', 'partially_received', 'received'], 'close');
  po.set({ status: 'closed', closedBy: req.user._id, closedAt: new Date(), updatedBy: req.user._id });
  await po.save();
  logger.info('Purchase order closed', { userId: String(req.user._id), poId: String(po._id) });
  res.json({ success: true, data: po });
});

/**
 * The vendor's GSTIN and state to pre-fill a new PO: from their latest PO, else the state named in
 * the vendor contact's address. Also the company's GST state.
 */
export const getVendorTaxProfile = handler('load the vendor tax profile', async (req: Request, res: Response) => {
  const vendor = paramId(req, 'Vendor');
  const [last, contact, company] = await Promise.all([
    PurchaseOrder.findOne({ vendor }).sort({ createdAt: -1 }).select('vendorGstin vendorState').lean(),
    Contact.findOne({ _id: vendor, isVendor: true }).select('address').lean(),
    companyTaxState()
  ]);
  if (!contact) throw notFound('Vendor');
  const addressState = last?.vendorState ? undefined : stateName(stateFromText(contact.address));
  res.json({
    success: true,
    data: {
      vendorGstin: last?.vendorGstin || '',
      vendorState: last?.vendorState || addressState || '',
      source: last?.vendorState ? 'previous_po' : addressState ? 'contact_address' : 'none',
      company: { stateCode: company.code || '', state: company.name || '', gstin: company.gstin }
    }
  });
});
