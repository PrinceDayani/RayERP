import mongoose, { Document, Schema } from 'mongoose';

export const RFQ_STATUSES = ['draft', 'sent', 'quoted', 'awarded', 'cancelled'] as const;
export type RfqStatus = typeof RFQ_STATUSES[number];

export interface IRfqLine {
  _id: mongoose.Types.ObjectId;
  item: mongoose.Types.ObjectId;
  quantity: number;
  materialRequest?: mongoose.Types.ObjectId;
  /** Index of the line within the material request's items. */
  mrLine?: number;
  remarks?: string;
}

export interface IQuoteLine {
  line: mongoose.Types.ObjectId;
  rate: number;
  gstRate: number;
}

export interface IVendorQuote {
  _id: mongoose.Types.ObjectId;
  vendor: mongoose.Types.ObjectId;
  lines: IQuoteLine[];
  deliveryDays?: number;
  paymentTerms?: string;
  validUntil?: Date;
  remarks?: string;
  recordedBy: mongoose.Types.ObjectId;
  recordedAt: Date;
}

/** A request for quotation sent to selected vendors, with the quotes they return. */
export interface IRequestForQuotation extends Document {
  rfqNumber: string;
  title?: string;
  project?: mongoose.Types.ObjectId;
  deliveryStore?: mongoose.Types.ObjectId;
  requiredBy?: Date;
  terms?: string;
  lines: IRfqLine[];
  vendors: mongoose.Types.ObjectId[];
  quotes: IVendorQuote[];
  status: RfqStatus;
  sentAt?: Date;
  awardedVendor?: mongoose.Types.ObjectId;
  awardedBy?: mongoose.Types.ObjectId;
  awardedAt?: Date;
  purchaseOrder?: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const rfqLineSchema = new Schema<IRfqLine>({
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  quantity: { type: Number, required: true, min: 0 },
  materialRequest: { type: Schema.Types.ObjectId, ref: 'MaterialRequest' },
  mrLine: { type: Number, min: 0 },
  remarks: { type: String, trim: true, maxlength: 200 }
}, { _id: true });

const quoteLineSchema = new Schema<IQuoteLine>({
  line: { type: Schema.Types.ObjectId, required: true },
  rate: { type: Number, required: true, min: 0 },
  gstRate: { type: Number, required: true, min: 0, max: 40 }
}, { _id: false });

const quoteSchema = new Schema<IVendorQuote>({
  vendor: { type: Schema.Types.ObjectId, ref: 'Contact', required: true },
  lines: { type: [quoteLineSchema], default: [] },
  deliveryDays: { type: Number, min: 0, max: 365 },
  paymentTerms: { type: String, trim: true, maxlength: 200 },
  validUntil: Date,
  remarks: { type: String, trim: true, maxlength: 500 },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  recordedAt: { type: Date, required: true }
}, { _id: true });

const rfqSchema = new Schema<IRequestForQuotation>({
  rfqNumber: { type: String, required: true },
  title: { type: String, trim: true, maxlength: 150 },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  deliveryStore: { type: Schema.Types.ObjectId, ref: 'InventoryStore' },
  requiredBy: Date,
  terms: { type: String, trim: true, maxlength: 2000 },
  lines: { type: [rfqLineSchema], required: true },
  vendors: [{ type: Schema.Types.ObjectId, ref: 'Contact' }],
  quotes: { type: [quoteSchema], default: [] },
  status: { type: String, enum: RFQ_STATUSES, default: 'draft' },
  sentAt: Date,
  awardedVendor: { type: Schema.Types.ObjectId, ref: 'Contact' },
  awardedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  awardedAt: Date,
  purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

rfqSchema.index({ rfqNumber: 1 }, { unique: true });
rfqSchema.index({ status: 1, createdAt: -1 });
rfqSchema.index({ project: 1, createdAt: -1 });
rfqSchema.index({ 'lines.materialRequest': 1 });
rfqSchema.index({ vendors: 1 });

export default mongoose.model<IRequestForQuotation>('RequestForQuotation', rfqSchema);
