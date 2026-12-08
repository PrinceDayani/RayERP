import { Request, Response } from 'express';
import { Types } from 'mongoose';
import GoodsReceipt from './GoodsReceipt';
import PurchaseOrder from './PurchaseOrder';
import InventoryStore from '../stores/InventoryStore';
import { receiptStatus } from './purchaseOrderService';
import { postMovement, reverseDocumentMovements } from '../stock/stockService';
import { roundQty } from '../stock/valuation';
import { cancelReason, itemLabel, loadItems, postIfValued } from '../stock/documentHelpers';
import { lineTax, sumTaxes } from '../shared/gst';
import { assertProjectAccess, assertStoreAccess, inTransaction, projectFilter, projectScope } from '../shared/access';
import {
  badRequest, businessDate, conflict, handler, lineArray, nonNegativeNumber, notFound, objectId, optionalDate,
  pagination, paramId, positiveNumber, queryEnum, queryId, text
} from '../shared/http';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { reverseJournal } from '../../../utils/glPosting';
import { logger } from '../../../utils/logger';

const VIEW_ALL = ['procurement.manage', 'inventory.manage'];
const EPSILON = 0.0005;

const POPULATE = [
  { path: 'vendor', select: 'name company' },
  { path: 'store', select: 'name code' },
  { path: 'project', select: 'name jobNumber' },
  { path: 'lines.item', select: 'code name unit' },
  { path: 'createdBy', select: 'name email' },
  { path: 'cancelledBy', select: 'name email' }
];

/**
 * Receive goods against an approved PO. Accepted quantities go into the delivery store at the PO
 * rate and the journal books Dr Inventory (taxable value) + Dr Input GST, Cr Payables (total).
 * Received quantity per line may not exceed the line's outstanding balance.
 */
export const createGoodsReceipt = handler('post the goods receipt', async (req: Request, res: Response) => {
  const body = req.body || {};
  const poId = objectId(body.purchaseOrder, 'purchaseOrder');
  const existingPo = await PurchaseOrder.findById(poId).lean();
  if (!existingPo) throw notFound('Purchase order');
  const store = await InventoryStore.findById(existingPo.deliveryStore).lean();
  if (!store) throw notFound('Delivery store');
  await assertStoreAccess(req.user, store);

  const receiptDate = businessDate(body.receiptDate, 'receiptDate')!;
  const header = {
    vendorInvoiceNo: text(body.vendorInvoiceNo, 'vendorInvoiceNo', 50),
    vendorInvoiceDate: optionalDate(body.vendorInvoiceDate, 'vendorInvoiceDate'),
    challanNo: text(body.challanNo, 'challanNo', 50),
    vehicleNo: text(body.vehicleNo, 'vehicleNo', 30),
    remarks: text(body.remarks, 'remarks', 500)
  };
  const inputs = lineArray(body.lines, 'lines').map((line, i) => {
    const receivedQty = roundQty(positiveNumber(line.receivedQty, `line ${i + 1} received quantity`));
    const acceptedQty = roundQty(nonNegativeNumber(line.acceptedQty ?? receivedQty, `line ${i + 1} accepted quantity`));
    if (acceptedQty > receivedQty + EPSILON) throw badRequest(`Line ${i + 1}: accepted quantity cannot exceed the received quantity`);
    const rejectedQty = roundQty(receivedQty - acceptedQty);
    const rejectionReason = text(line.rejectionReason, `line ${i + 1} rejection reason`, 200);
    if (rejectedQty > EPSILON && !rejectionReason) throw badRequest(`Line ${i + 1}: give a reason for the rejected quantity`);
    return { poLine: objectId(line.poLine, `line ${i + 1} PO line`), receivedQty, acceptedQty, rejectedQty, rejectionReason };
  });
  if (new Set(inputs.map(l => String(l.poLine))).size !== inputs.length) throw badRequest('Each PO line may appear only once per GRN');
  const items = await loadItems(existingPo.lines.map(l => l.item), false);

  const grn = await inTransaction(async session => {
    const po = await PurchaseOrder.findById(poId).session(session);
    if (!po) throw notFound('Purchase order');
    if (!['approved', 'partially_received'].includes(po.status)) throw conflict(`Goods can only be received against an approved PO; this one is ${po.status.replace('_', ' ')}`);
    const grnNumber = await generateDocumentNumber('GRN', session);
    const doc = new GoodsReceipt({
      grnNumber, purchaseOrder: po._id, poNumber: po.poNumber, vendor: po.vendor, store: po.deliveryStore, project: po.project,
      receiptDate, taxType: po.taxType, ...header, lines: [], createdBy: req.user._id
    });

    for (const input of inputs) {
      const poLine = po.lines.find(l => String(l._id) === String(input.poLine));
      if (!poLine) throw badRequest('A GRN line refers to a line that is not on this PO');
      const label = itemLabel(items.get(String(poLine.item))!);
      const outstanding = roundQty(poLine.quantity - poLine.receivedQty);
      if (input.receivedQty > outstanding + EPSILON) {
        throw badRequest(`${label}: received ${input.receivedQty} is more than the ${outstanding} outstanding on the PO`);
      }
      if (input.acceptedQty > EPSILON) {
        await postMovement({
          store: po.deliveryStore, item: poLine.item, itemLabel: label,
          type: 'RECEIPT', quantity: input.acceptedQty, rate: poLine.rate, date: receiptDate,
          sourceType: 'GRN', sourceId: doc._id as Types.ObjectId, sourceNumber: grnNumber,
          project: po.project, remarks: po.poNumber, createdBy: req.user._id
        }, session);
      }
      poLine.receivedQty = roundQty(poLine.receivedQty + input.acceptedQty);
      poLine.rejectedQty = roundQty(poLine.rejectedQty + input.rejectedQty);
      doc.lines.push({
        poLine: poLine._id, item: poLine.item, receivedQty: input.receivedQty, acceptedQty: input.acceptedQty,
        rejectedQty: input.rejectedQty, rejectionReason: input.rejectionReason, rate: poLine.rate, gstRate: poLine.gstRate,
        ...lineTax(input.acceptedQty, poLine.rate, poLine.gstRate, po.taxType)
      });
    }

    const totals = sumTaxes(doc.lines);
    doc.set(totals);
    const project = po.project;
    doc.journalEntry = await postIfValued({
      date: receiptDate,
      description: `GRN ${grnNumber}: ${po.vendorName} against ${po.poNumber}`,
      reference: grnNumber,
      sourceId: doc._id as Types.ObjectId,
      createdBy: req.user._id,
      lines: [
        { account: 'INVENTORY', debit: totals.subtotal, project, description: `Materials received, ${po.poNumber}` },
        { account: 'INPUT_CGST', debit: totals.cgstTotal, project },
        { account: 'INPUT_SGST', debit: totals.sgstTotal, project },
        { account: 'INPUT_IGST', debit: totals.igstTotal, project },
        {
          account: 'PAYABLES', credit: totals.grandTotal, project,
          description: `${po.vendorName}${header.vendorInvoiceNo ? `, invoice ${header.vendorInvoiceNo}` : ''}`
        }
      ]
    }, session);
    po.status = receiptStatus(po);
    po.updatedBy = req.user._id;
    await po.save({ session });
    await doc.save({ session });
    return doc;
  });

  logger.info('Goods receipt posted', { userId: String(req.user._id), grnId: String(grn._id), poId: String(poId) });
  res.status(201).json({ success: true, data: grn });
});

/** Reverse a GRN: stock out at the received values, journal reversed, PO quantities restored. */
export const cancelGoodsReceipt = handler('cancel the goods receipt', async (req: Request, res: Response) => {
  const id = paramId(req, 'Goods receipt');
  const reason = cancelReason(req.body);
  const existing = await GoodsReceipt.findById(id).lean();
  if (!existing) throw notFound('Goods receipt');
  await assertProjectAccess(req.user, existing.project, VIEW_ALL);
  const items = await loadItems(existing.lines.map(l => l.item), false);

  const doc = await inTransaction(async session => {
    const grn = await GoodsReceipt.findById(id).session(session);
    if (!grn || grn.status !== 'posted') throw conflict('Only a posted goods receipt can be cancelled');
    await reverseDocumentMovements('GRN', grn._id as Types.ObjectId, req.user._id, `GRN cancelled: ${reason}`, session,
      itemId => itemLabel(items.get(itemId) ?? { code: '', name: 'an item' }));
    if (grn.journalEntry) {
      const reversal = await reverseJournal(grn.journalEntry, req.user._id, `${grn.grnNumber} cancelled: ${reason}`, session);
      grn.reversalJournalEntry = reversal._id as Types.ObjectId;
    }
    const po = await PurchaseOrder.findById(grn.purchaseOrder).session(session);
    if (po) {
      for (const line of grn.lines) {
        const poLine = po.lines.find(l => String(l._id) === String(line.poLine));
        if (!poLine) continue;
        poLine.receivedQty = Math.max(0, roundQty(poLine.receivedQty - line.acceptedQty));
        poLine.rejectedQty = Math.max(0, roundQty(poLine.rejectedQty - line.rejectedQty));
      }
      po.status = receiptStatus(po);
      po.updatedBy = req.user._id;
      await po.save({ session });
    }
    grn.set({ status: 'cancelled', cancelledBy: req.user._id, cancelledAt: new Date(), cancelReason: reason });
    await grn.save({ session });
    return grn;
  });

  logger.info('Goods receipt cancelled', { userId: String(req.user._id), grnId: String(doc._id) });
  res.json({ success: true, data: doc });
});

export const listGoodsReceipts = handler('list goods receipts', async (req: Request, res: Response) => {
  const { page, limit, skip } = pagination(req);
  const scope = await projectScope(req.user, VIEW_ALL);
  const filter: Record<string, unknown> = { ...projectFilter(scope, 'project', true) };
  const po = queryId(req, 'purchaseOrder');
  if (po) filter.purchaseOrder = po;
  const store = queryId(req, 'store');
  if (store) filter.store = store;
  const vendor = queryId(req, 'vendor');
  if (vendor) filter.vendor = vendor;
  const status = queryEnum(req, 'status', ['posted', 'cancelled'] as const);
  if (status) filter.status = status;
  const [rows, total] = await Promise.all([
    GoodsReceipt.find(filter).populate(POPULATE).sort({ receiptDate: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    GoodsReceipt.countDocuments(filter)
  ]);
  res.json({ success: true, data: rows, pagination: { page, limit, total } });
});

export const getGoodsReceipt = handler('load the goods receipt', async (req: Request, res: Response) => {
  const grn = await GoodsReceipt.findById(paramId(req, 'Goods receipt')).populate(POPULATE).populate('purchaseOrder', 'poNumber vendorName').lean();
  if (!grn) throw notFound('Goods receipt');
  await assertProjectAccess(req.user, (grn.project as any)?._id, VIEW_ALL);
  res.json({ success: true, data: grn });
});
