import mongoose, { Document, Schema } from 'mongoose';

export const PO_STATUSES = ['draft', 'submitted', 'approved', 'partially_received', 'received', 'closed', 'cancelled'] as const;
export type PoStatus = typeof PO_STATUSES[number];

export interface IPoLine {
  _id: mongoose.Types.ObjectId;
  item: mongoose.Types.ObjectId;
  description: string;
  unit: string;
  hsnCode?: string;
  quantity: number;
  rate: number;
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
  /** Accepted quantity received so far, across GRNs. */
  receivedQty: number;
  rejectedQty: number;
  rfqLine?: mongoose.Types.ObjectId;
  materialRequest?: mongoose.Types.ObjectId;
}

/** A purchase order to a vendor, delivered to a store. */
export interface IPurchaseOrder extends Document {
  poNumber: string;
  poDate: Date;
  vendor: mongoose.Types.ObjectId;
  vendorName: string;
  vendorGstin?: string;
  vendorState: string;
  vendorStateCode: string;
  companyStateCode: string;
  taxType: 'INTRA' | 'INTER';
  project?: mongoose.Types.ObjectId;
  deliveryStore: mongoose.Types.ObjectId;
  expectedDelivery?: Date;
  rfq?: mongoose.Types.ObjectId;
  lines: IPoLine[];
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  grandTotal: number;
  paymentTerms?: string;
  terms?: string;
  notes?: string;
  status: PoStatus;
  submittedBy?: mongoose.Types.ObjectId;
  submittedAt?: Date;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  returnNote?: string;
  closedBy?: mongoose.Types.ObjectId;
  closedAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const poLineSchema = new Schema<IPoLine>({
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  description: { type: String, required: true, trim: true, maxlength: 200 },
  unit: { type: String, required: true, trim: true, maxlength: 20 },
  hsnCode: { type: String, trim: true, maxlength: 8 },
  quantity: { type: Number, required: true, min: 0 },
  rate: { type: Number, required: true, min: 0 },
  gstRate: { type: Number, required: true, min: 0, max: 40 },
  taxableValue: { type: Number, required: true, min: 0 },
  cgst: { type: Number, default: 0, min: 0 },
  sgst: { type: Number, default: 0, min: 0 },
  igst: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 },
  receivedQty: { type: Number, default: 0, min: 0 },
  rejectedQty: { type: Number, default: 0, min: 0 },
  rfqLine: { type: Schema.Types.ObjectId },
  materialRequest: { type: Schema.Types.ObjectId, ref: 'MaterialRequest' }
}, { _id: true });

const purchaseOrderSchema = new Schema<IPurchaseOrder>({
  poNumber: { type: String, required: true },
  poDate: { type: Date, required: true },
  vendor: { type: Schema.Types.ObjectId, ref: 'Contact', required: true },
  vendorName: { type: String, required: true, trim: true, maxlength: 200 },
  vendorGstin: { type: String, trim: true, uppercase: true, maxlength: 15 },
  vendorState: { type: String, required: true, trim: true, maxlength: 80 },
  vendorStateCode: { type: String, required: true, maxlength: 2 },
  companyStateCode: { type: String, required: true, maxlength: 2 },
  taxType: { type: String, enum: ['INTRA', 'INTER'], required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  deliveryStore: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  expectedDelivery: Date,
  rfq: { type: Schema.Types.ObjectId, ref: 'RequestForQuotation' },
  lines: { type: [poLineSchema], required: true },
  subtotal: { type: Number, default: 0 },
  cgstTotal: { type: Number, default: 0 },
  sgstTotal: { type: Number, default: 0 },
  igstTotal: { type: Number, default: 0 },
  taxTotal: { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  paymentTerms: { type: String, trim: true, maxlength: 300 },
  terms: { type: String, trim: true, maxlength: 4000 },
  notes: { type: String, trim: true, maxlength: 1000 },
  status: { type: String, enum: PO_STATUSES, default: 'draft' },
  submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  submittedAt: Date,
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  approvedAt: Date,
  returnNote: { type: String, trim: true, maxlength: 500 },
  closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  closedAt: Date,
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true, collection: 'purchaseorders' });

purchaseOrderSchema.index({ poNumber: 1 }, { unique: true });
purchaseOrderSchema.index({ status: 1, poDate: -1 });
purchaseOrderSchema.index({ vendor: 1, poDate: -1 });
purchaseOrderSchema.index({ project: 1, status: 1 });
purchaseOrderSchema.index({ deliveryStore: 1, status: 1 });
purchaseOrderSchema.index({ rfq: 1 });

export default mongoose.model<IPurchaseOrder>('PurchaseOrder', purchaseOrderSchema);
