import mongoose, { Document, Schema } from 'mongoose';

export type SubcontractBillStatus = 'draft' | 'submitted' | 'approved' | 'paid' | 'cancelled';
export type DeducteeType = 'individual_huf' | 'other';

export interface ISubcontractBillLine {
  woItemId: mongoose.Types.ObjectId;
  boqItemId?: mongoose.Types.ObjectId;
  description: string;
  unit: string;
  rate: number;
  contractQty: number;
  previousQty: number;
  thisQty: number;
  cumulativeQty: number;
  previousAmount: number;
  thisAmount: number;
  cumulativeAmount: number;
}

export interface ISubcontractBillTotals {
  gross: number;
  retention: number;
  tds: number;
  materialRecovery: number;
  advanceRecovery: number;
  penalties: number;
  otherDeductions: number;
  totalDeductions: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstTotal: number;
  netPayable: number;
}

export interface ISubcontractBillPayment {
  date: Date;
  amount: number;
  method: 'bank-transfer' | 'cheque' | 'cash' | 'upi' | 'other';
  reference?: string;
  journalEntry?: mongoose.Types.ObjectId;
  recordedBy: mongoose.Types.ObjectId;
  recordedAt: Date;
}

/** Subcontractor running-account bill against a work order, from verified subcontract measurements. */
export interface ISubcontractBill extends Document {
  project: mongoose.Types.ObjectId;
  workOrder: mongoose.Types.ObjectId;
  subcontractor: mongoose.Types.ObjectId;
  subcontractorName: string;
  sequence: number;
  billNumber?: string;
  subcontractorInvoiceNumber?: string;
  subcontractorInvoiceDate?: Date;
  periodFrom: Date;
  periodTo: Date;
  billDate: Date;
  status: SubcontractBillStatus;
  lines: ISubcontractBillLine[];
  measurements: mongoose.Types.ObjectId[];
  deductions: {
    retentionPercent: number;
    tdsPercent: number;
    deducteeType: DeducteeType;
    materialRecovery: number;
    materialRecoveryNote?: string;
    advanceRecovery: number;
    penalties: { description: string; amount: number }[];
    others: { description: string; amount: number }[];
  };
  gst: {
    registered: boolean;
    rate: number;
    type: 'INTRA' | 'INTER';
    companyStateCode?: string;
    subcontractorStateCode?: string;
    subcontractorGstin?: string;
  };
  totals: ISubcontractBillTotals;
  payments: ISubcontractBillPayment[];
  paidAmount: number;
  journalEntry?: mongoose.Types.ObjectId;
  reversalJournalEntry?: mongoose.Types.ObjectId;
  submittedBy?: mongoose.Types.ObjectId;
  submittedAt?: Date;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  returnReason?: string;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  remarks?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<ISubcontractBillLine>({
  woItemId: { type: Schema.Types.ObjectId, required: true },
  boqItemId: { type: Schema.Types.ObjectId },
  description: { type: String, required: true },
  unit: { type: String, required: true },
  rate: { type: Number, required: true, min: 0 },
  contractQty: { type: Number, default: 0, min: 0 },
  previousQty: { type: Number, default: 0, min: 0 },
  thisQty: { type: Number, default: 0, min: 0 },
  cumulativeQty: { type: Number, default: 0, min: 0 },
  previousAmount: { type: Number, default: 0, min: 0 },
  thisAmount: { type: Number, default: 0, min: 0 },
  cumulativeAmount: { type: Number, default: 0, min: 0 }
}, { _id: false });

const amountLine = { _id: false, description: { type: String, trim: true, maxlength: 200 }, amount: { type: Number, min: 0 } };

const totalsSchema = new Schema<ISubcontractBillTotals>({
  gross: { type: Number, default: 0 },
  retention: { type: Number, default: 0 },
  tds: { type: Number, default: 0 },
  materialRecovery: { type: Number, default: 0 },
  advanceRecovery: { type: Number, default: 0 },
  penalties: { type: Number, default: 0 },
  otherDeductions: { type: Number, default: 0 },
  totalDeductions: { type: Number, default: 0 },
  cgst: { type: Number, default: 0 },
  sgst: { type: Number, default: 0 },
  igst: { type: Number, default: 0 },
  gstTotal: { type: Number, default: 0 },
  netPayable: { type: Number, default: 0 }
}, { _id: false });

const paymentSchema = new Schema<ISubcontractBillPayment>({
  date: { type: Date, required: true },
  amount: { type: Number, required: true, min: 0 },
  method: { type: String, enum: ['bank-transfer', 'cheque', 'cash', 'upi', 'other'], default: 'bank-transfer' },
  reference: { type: String, trim: true, maxlength: 100 },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  recordedAt: { type: Date, default: Date.now }
}, { _id: true });

const subcontractBillSchema = new Schema<ISubcontractBill>({
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  workOrder: { type: Schema.Types.ObjectId, ref: 'WorkOrder', required: true },
  subcontractor: { type: Schema.Types.ObjectId, ref: 'Contact', required: true },
  subcontractorName: { type: String, required: true },
  sequence: { type: Number, required: true, min: 1 },
  billNumber: { type: String },
  subcontractorInvoiceNumber: { type: String, trim: true, maxlength: 60 },
  subcontractorInvoiceDate: Date,
  periodFrom: { type: Date, required: true },
  periodTo: { type: Date, required: true },
  billDate: { type: Date, required: true },
  status: { type: String, enum: ['draft', 'submitted', 'approved', 'paid', 'cancelled'], default: 'draft' },
  lines: { type: [lineSchema], default: [] },
  measurements: [{ type: Schema.Types.ObjectId, ref: 'Measurement' }],
  deductions: {
    retentionPercent: { type: Number, default: 0, min: 0, max: 100 },
    tdsPercent: { type: Number, default: 2, min: 0, max: 100 },
    deducteeType: { type: String, enum: ['individual_huf', 'other'], default: 'other' },
    materialRecovery: { type: Number, default: 0, min: 0 },
    materialRecoveryNote: { type: String, trim: true, maxlength: 300 },
    advanceRecovery: { type: Number, default: 0, min: 0 },
    penalties: [amountLine],
    others: [amountLine]
  },
  gst: {
    registered: { type: Boolean, default: false },
    rate: { type: Number, default: 18, min: 0, max: 100 },
    type: { type: String, enum: ['INTRA', 'INTER'], default: 'INTRA' },
    companyStateCode: String,
    subcontractorStateCode: String,
    subcontractorGstin: String
  },
  totals: { type: totalsSchema, default: () => ({}) },
  payments: { type: [paymentSchema], default: [] },
  paidAmount: { type: Number, default: 0, min: 0 },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  reversalJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  submittedAt: Date,
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  approvedAt: Date,
  returnReason: { type: String, trim: true, maxlength: 500 },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  remarks: { type: String, trim: true, maxlength: 1000 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

subcontractBillSchema.index({ workOrder: 1, sequence: 1 }, { unique: true });
subcontractBillSchema.index({ billNumber: 1 }, { unique: true, partialFilterExpression: { billNumber: { $type: 'string' } } });
// One open draft per work order, so two drafts cannot claim the same measurements
subcontractBillSchema.index({ workOrder: 1 }, { unique: true, partialFilterExpression: { status: 'draft' }, name: 'one_draft_per_work_order' });
subcontractBillSchema.index({ project: 1, status: 1, createdAt: -1 });

export default mongoose.model<ISubcontractBill>('SubcontractBill', subcontractBillSchema);
