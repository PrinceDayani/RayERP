import mongoose, { Schema, Document, Types } from 'mongoose';
import { RATE_BASES, RateBasis } from './Equipment';

export interface IHireBillLine {
  project: Types.ObjectId;
  logCount: number;
  workingHours: number;
  billableDays: number;
  onHireDays: number;
  // Units in the rate basis: hours, days or months
  actualQuantity: number;
  minimumAdjustment: number;
  quantity: number;
  amount: number;
}

export interface IHireBill extends Document {
  billNumber: string;
  vendor: Types.ObjectId;
  equipment: Types.ObjectId;
  // YYYY-MM-DD, inclusive
  periodFrom: string;
  periodTo: string;
  billDate: string;
  vendorInvoiceNumber?: string;
  vendorInvoiceDate?: string;
  rateBasis: RateBasis;
  rate: number;
  minimumBilling: number;
  lines: IHireBillLine[];
  logs: Types.ObjectId[];
  taxableAmount: number;
  gstRate: number;
  supplyType: 'intra-state' | 'inter-state' | 'exempt';
  companyState?: string;
  vendorState?: string;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  status: 'draft' | 'posted' | 'cancelled';
  journalEntry?: Types.ObjectId | null;
  reversalEntry?: Types.ObjectId | null;
  notes?: string;
  createdBy: Types.ObjectId;
  postedBy?: Types.ObjectId;
  postedAt?: Date;
  cancelledBy?: Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<IHireBillLine>(
  {
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    logCount: { type: Number, default: 0, min: 0 },
    workingHours: { type: Number, default: 0, min: 0 },
    billableDays: { type: Number, default: 0, min: 0 },
    onHireDays: { type: Number, default: 0, min: 0 },
    actualQuantity: { type: Number, default: 0, min: 0 },
    minimumAdjustment: { type: Number, default: 0, min: 0 },
    quantity: { type: Number, required: true, min: 0 },
    amount: { type: Number, required: true, min: 0 }
  },
  { _id: false }
);

const hireBillSchema = new Schema<IHireBill>(
  {
    billNumber: { type: String, required: true, unique: true },
    vendor: { type: Schema.Types.ObjectId, ref: 'Contact', required: true },
    equipment: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    periodFrom: { type: String, required: true },
    periodTo: { type: String, required: true },
    billDate: { type: String, required: true },
    vendorInvoiceNumber: { type: String, trim: true },
    vendorInvoiceDate: { type: String },
    rateBasis: { type: String, enum: RATE_BASES, required: true },
    rate: { type: Number, required: true, min: 0 },
    minimumBilling: { type: Number, default: 0, min: 0 },
    lines: { type: [lineSchema], default: [] },
    logs: [{ type: Schema.Types.ObjectId, ref: 'EquipmentLog' }],
    taxableAmount: { type: Number, required: true, min: 0 },
    gstRate: { type: Number, required: true, min: 0, max: 28 },
    supplyType: { type: String, enum: ['intra-state', 'inter-state', 'exempt'], required: true },
    companyState: { type: String, trim: true },
    vendorState: { type: String, trim: true },
    cgst: { type: Number, default: 0, min: 0 },
    sgst: { type: Number, default: 0, min: 0 },
    igst: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ['draft', 'posted', 'cancelled'], default: 'draft' },
    journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
    reversalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    postedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    postedAt: { type: Date },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelledAt: { type: Date },
    cancelReason: { type: String, trim: true }
  },
  { timestamps: true }
);

hireBillSchema.index({ status: 1, billDate: -1 });
hireBillSchema.index({ vendor: 1, billDate: -1 });
hireBillSchema.index({ equipment: 1, status: 1, periodFrom: 1 });
hireBillSchema.index({ 'lines.project': 1, status: 1, billDate: 1 });
hireBillSchema.index({ billDate: -1 });

export default mongoose.model<IHireBill>('HireBill', hireBillSchema);
