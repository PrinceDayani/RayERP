import mongoose, { Document, Schema } from 'mongoose';

export const PAY_RUN_STATUSES = ['draft', 'computed', 'approved', 'posted', 'paid'] as const;
export type PayRunStatus = typeof PAY_RUN_STATUSES[number];

export const SCOPE_TYPES = ['all', 'department', 'location'] as const;
export type ScopeType = typeof SCOPE_TYPES[number];

export interface IPayRunScope {
  type: ScopeType;
  // Department name or Location name; blank for 'all'.
  value?: string;
}

export interface IPayRunTotals {
  employees: number;
  gross: number;
  pf: number;
  esi: number;
  pt: number;
  tds: number;
  advance: number;
  otherDeductions: number;
  deductions: number;
  net: number;
  employerEpf: number;
  employerEps: number;
  employerEdli: number;
  employerPfAdmin: number;
  employerEsi: number;
}

export interface ISkippedEmployee {
  employee: mongoose.Types.ObjectId;
  name: string;
  reason: string;
}

export interface IPayRunReversal {
  journalEntry: mongoose.Types.ObjectId;
  reason: string;
  by: mongoose.Types.ObjectId;
  at: Date;
}

export interface IPayRun extends Document {
  number: string;
  year: number;
  month: number;
  scope: IPayRunScope;
  // 'all', 'department:<name>' or 'location:<name>': one run per month per scope.
  scopeKey: string;
  status: PayRunStatus;
  totals: IPayRunTotals;
  skipped: ISkippedEmployee[];
  remarks?: string;
  createdBy: mongoose.Types.ObjectId;
  // Who last computed the run or changed its inputs; may not approve it unless an administrator.
  preparedBy?: mongoose.Types.ObjectId;
  preparedAt?: Date;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  postedBy?: mongoose.Types.ObjectId;
  postedAt?: Date;
  journalEntry?: mongoose.Types.ObjectId;
  paidBy?: mongoose.Types.ObjectId;
  paidAt?: Date;
  paymentDate?: Date;
  bankReference?: string;
  paymentJournalEntry?: mongoose.Types.ObjectId;
  reversals: IPayRunReversal[];
  createdAt: Date;
  updatedAt: Date;
}

const money = { type: Number, default: 0 };

const payRunSchema = new Schema<IPayRun>({
  number: { type: String, required: true, unique: true },
  year: { type: Number, required: true, min: 2000, max: 2100 },
  month: { type: Number, required: true, min: 1, max: 12 },
  scope: {
    type: { type: String, enum: SCOPE_TYPES, required: true },
    value: { type: String, trim: true, maxlength: 120 },
  },
  scopeKey: { type: String, required: true },
  status: { type: String, enum: PAY_RUN_STATUSES, default: 'draft' },
  totals: {
    employees: { type: Number, default: 0 },
    gross: money,
    pf: money,
    esi: money,
    pt: money,
    tds: money,
    advance: money,
    otherDeductions: money,
    deductions: money,
    net: money,
    employerEpf: money,
    employerEps: money,
    employerEdli: money,
    employerPfAdmin: money,
    employerEsi: money,
  },
  skipped: [{
    _id: false,
    employee: { type: Schema.Types.ObjectId, ref: 'Employee' },
    name: String,
    reason: String,
  }],
  remarks: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  preparedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  preparedAt: Date,
  approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  approvedAt: Date,
  postedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  postedAt: Date,
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  paidBy: { type: Schema.Types.ObjectId, ref: 'User' },
  paidAt: Date,
  paymentDate: Date,
  bankReference: { type: String, trim: true, maxlength: 60 },
  paymentJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  reversals: [{
    _id: false,
    journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
    reason: String,
    by: { type: Schema.Types.ObjectId, ref: 'User' },
    at: Date,
  }],
}, { timestamps: true });

payRunSchema.index({ year: 1, month: 1, scopeKey: 1 }, { unique: true });
// Run register, newest period first, optionally by status.
payRunSchema.index({ year: -1, month: -1 });
payRunSchema.index({ status: 1, year: -1, month: -1 });

export default mongoose.model<IPayRun>('PayRun', payRunSchema);
