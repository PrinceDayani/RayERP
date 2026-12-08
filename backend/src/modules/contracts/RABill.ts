import mongoose, { Document, Schema } from 'mongoose';

export type RABillStatus = 'draft' | 'submitted' | 'certified' | 'paid' | 'cancelled';

export interface IRABillLine {
  boqItemId: mongoose.Types.ObjectId;
  itemCode: string;
  description: string;
  unit: string;
  rate: number;
  plannedQty: number;
  previousQty: number;
  thisQty: number;
  cumulativeQty: number;
  previousAmount: number;
  thisAmount: number;
  cumulativeAmount: number;
  certifiedQty?: number;
  certifiedAmount?: number;
}

export interface IRABillTotals {
  gross: number;
  retention: number;
  advanceRecovery: number;
  tds: number;
  labourCess: number;
  securityDeposit: number;
  otherDeductions: number;
  totalDeductions: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstTotal: number;
  netReceivable: number;
}

export interface IRABillDeductions {
  retentionPercent: number;
  advanceRecoveryMode: 'amount' | 'percent';
  advanceRecoveryValue: number;
  tdsPercent: number;
  labourCessPercent: number;
  securityDepositPercent: number;
  others: { description: string; amount: number }[];
}

export interface IRABillGst {
  rate: number;
  type: 'INTRA' | 'INTER';
  companyStateCode?: string;
  clientStateCode?: string;
  clientGstin?: string;
}

export interface IRABillReceipt {
  date: Date;
  amount: number;
  bankReference?: string;
  journalEntry?: mongoose.Types.ObjectId;
  recordedBy: mongoose.Types.ObjectId;
  recordedAt: Date;
}

/** Client running-account bill: verified measurements of a period priced at BOQ rates. */
export interface IRABill extends Document {
  project: mongoose.Types.ObjectId;
  boq: mongoose.Types.ObjectId;
  raSequence: number;
  raNumber: string;
  billNumber?: string;
  periodFrom: Date;
  periodTo: Date;
  billDate: Date;
  status: RABillStatus;
  lines: IRABillLine[];
  measurements: mongoose.Types.ObjectId[];
  deductions: IRABillDeductions;
  gst: IRABillGst;
  claimed: IRABillTotals;
  certified?: IRABillTotals;
  certifiedDate?: Date;
  certificateReference?: string;
  certificationRemarks?: string;
  certifiedBy?: mongoose.Types.ObjectId;
  receipts: IRABillReceipt[];
  receivedAmount: number;
  journalEntry?: mongoose.Types.ObjectId;
  reversalJournalEntry?: mongoose.Types.ObjectId;
  submittedBy?: mongoose.Types.ObjectId;
  submittedAt?: Date;
  returnReason?: string;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  remarks?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<IRABillLine>({
  boqItemId: { type: Schema.Types.ObjectId, required: true },
  itemCode: { type: String, required: true },
  description: { type: String, required: true },
  unit: { type: String, required: true },
  rate: { type: Number, required: true, min: 0 },
  plannedQty: { type: Number, default: 0, min: 0 },
  previousQty: { type: Number, default: 0, min: 0 },
  thisQty: { type: Number, default: 0, min: 0 },
  cumulativeQty: { type: Number, default: 0, min: 0 },
  previousAmount: { type: Number, default: 0, min: 0 },
  thisAmount: { type: Number, default: 0, min: 0 },
  cumulativeAmount: { type: Number, default: 0, min: 0 },
  certifiedQty: { type: Number, min: 0 },
  certifiedAmount: { type: Number, min: 0 }
}, { _id: false });

const totalsSchema = new Schema<IRABillTotals>({
  gross: { type: Number, default: 0 },
  retention: { type: Number, default: 0 },
  advanceRecovery: { type: Number, default: 0 },
  tds: { type: Number, default: 0 },
  labourCess: { type: Number, default: 0 },
  securityDeposit: { type: Number, default: 0 },
  otherDeductions: { type: Number, default: 0 },
  totalDeductions: { type: Number, default: 0 },
  cgst: { type: Number, default: 0 },
  sgst: { type: Number, default: 0 },
  igst: { type: Number, default: 0 },
  gstTotal: { type: Number, default: 0 },
  netReceivable: { type: Number, default: 0 }
}, { _id: false });

const receiptSchema = new Schema<IRABillReceipt>({
  date: { type: Date, required: true },
  amount: { type: Number, required: true, min: 0 },
  bankReference: { type: String, trim: true, maxlength: 100 },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  recordedAt: { type: Date, default: Date.now }
}, { _id: true });

const raBillSchema = new Schema<IRABill>({
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  boq: { type: Schema.Types.ObjectId, ref: 'BOQ', required: true },
  raSequence: { type: Number, required: true, min: 1 },
  raNumber: { type: String, required: true },
  billNumber: { type: String },
  periodFrom: { type: Date, required: true },
  periodTo: { type: Date, required: true },
  billDate: { type: Date, required: true },
  status: { type: String, enum: ['draft', 'submitted', 'certified', 'paid', 'cancelled'], default: 'draft' },
  lines: { type: [lineSchema], default: [] },
  measurements: [{ type: Schema.Types.ObjectId, ref: 'Measurement' }],
  deductions: {
    retentionPercent: { type: Number, default: 0, min: 0, max: 100 },
    advanceRecoveryMode: { type: String, enum: ['amount', 'percent'], default: 'percent' },
    advanceRecoveryValue: { type: Number, default: 0, min: 0 },
    tdsPercent: { type: Number, default: 0, min: 0, max: 100 },
    labourCessPercent: { type: Number, default: 0, min: 0, max: 100 },
    securityDepositPercent: { type: Number, default: 0, min: 0, max: 100 },
    others: [{ _id: false, description: { type: String, trim: true, maxlength: 200 }, amount: { type: Number, min: 0 } }]
  },
  gst: {
    rate: { type: Number, default: 18, min: 0, max: 100 },
    type: { type: String, enum: ['INTRA', 'INTER'], default: 'INTRA' },
    companyStateCode: String,
    clientStateCode: String,
    clientGstin: String
  },
  claimed: { type: totalsSchema, default: () => ({}) },
  certified: { type: totalsSchema },
  certifiedDate: Date,
  certificateReference: { type: String, trim: true, maxlength: 100 },
  certificationRemarks: { type: String, trim: true, maxlength: 500 },
  certifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  receipts: { type: [receiptSchema], default: [] },
  receivedAmount: { type: Number, default: 0, min: 0 },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  reversalJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  submittedAt: Date,
  returnReason: { type: String, trim: true, maxlength: 500 },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  remarks: { type: String, trim: true, maxlength: 1000 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

raBillSchema.index({ project: 1, raSequence: 1 }, { unique: true });
raBillSchema.index({ billNumber: 1 }, { unique: true, partialFilterExpression: { billNumber: { $type: 'string' } } });
// One open draft per project, so two drafts cannot claim the same measurements
raBillSchema.index({ project: 1 }, { unique: true, partialFilterExpression: { status: 'draft' }, name: 'one_draft_per_project' });
raBillSchema.index({ project: 1, status: 1, createdAt: -1 });
raBillSchema.index({ boq: 1, status: 1 });

export default mongoose.model<IRABill>('RABill', raBillSchema);
