import mongoose, { Document, Schema } from 'mongoose';
import { IAdvanceRecovery, IComponentAmounts } from './Payslip';

export const SETTLEMENT_STATUSES = ['draft', 'approved', 'posted', 'paid', 'cancelled'] as const;
export type SettlementStatus = typeof SETTLEMENT_STATUSES[number];

export type NoticeType = 'none' | 'recover' | 'pay';

export interface ISettlementInputs {
  pendingSalaryDays: number;
  leaveEncashmentDays: number;
  noticeType: NoticeType;
  noticeDays: number;
  tds: number;
  otherEarnings: number;
  otherEarningsNote?: string;
  otherDeductions: number;
  otherDeductionsNote?: string;
  remarks?: string;
}

export interface ISettlementStatement {
  pendingSalary: {
    days: number;
    calendarDays: number;
    earnings: IComponentAmounts;
    gross: number;
    pf: number;
    esi: number;
    pt: number;
    tds: number;
    employer: { epf: number; eps: number; edli: number; pfAdmin: number; esi: number };
  };
  leaveEncashment: { days: number; rate: number; amount: number };
  gratuity: { eligible: boolean; years: number; wage: number; amount: number; capped: boolean };
  noticePay: { type: NoticeType; days: number; rate: number; amount: number };
  advanceRecovery: { amount: number; items: IAdvanceRecovery[] };
  otherEarnings: number;
  otherDeductions: number;
  totalEarnings: number;
  totalDeductions: number;
  netPayable: number;
}

// Full and final settlement for a leaving employee: draft -> approved -> posted -> paid.
export interface IFinalSettlement extends Document {
  number: string;
  employee: mongoose.Types.ObjectId;
  // Calendar day, stored as UTC midnight of YYYY-MM-DD.
  lastWorkingDay: Date;
  status: SettlementStatus;
  employeeSnapshot: {
    employeeId: string;
    name: string;
    department?: string;
    designation?: string;
    dateOfJoining?: Date;
  };
  structure: mongoose.Types.ObjectId;
  monthly: IComponentAmounts;
  monthlyGross: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  service: { years: number; months: number; days: number };
  inputs: ISettlementInputs;
  statement: ISettlementStatement;
  notes: string[];
  createdBy: mongoose.Types.ObjectId;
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
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const allowance = [{ _id: false, name: String, amount: Number }];
const components = {
  basic: Number,
  da: Number,
  hra: Number,
  conveyance: Number,
  specialAllowance: Number,
  otherAllowances: allowance,
};

const finalSettlementSchema = new Schema<IFinalSettlement>({
  number: { type: String, required: true, unique: true },
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  lastWorkingDay: { type: Date, required: true },
  status: { type: String, enum: SETTLEMENT_STATUSES, default: 'draft' },
  employeeSnapshot: {
    employeeId: String,
    name: String,
    department: String,
    designation: String,
    dateOfJoining: Date,
  },
  structure: { type: Schema.Types.ObjectId, ref: 'SalaryStructure', required: true },
  monthly: components,
  monthlyGross: Number,
  pfApplicable: Boolean,
  esiApplicable: Boolean,
  service: { years: Number, months: Number, days: Number },
  inputs: {
    pendingSalaryDays: { type: Number, default: 0, min: 0, max: 31 },
    leaveEncashmentDays: { type: Number, default: 0, min: 0, max: 400 },
    noticeType: { type: String, enum: ['none', 'recover', 'pay'], default: 'none' },
    noticeDays: { type: Number, default: 0, min: 0, max: 365 },
    tds: { type: Number, default: 0, min: 0 },
    otherEarnings: { type: Number, default: 0, min: 0 },
    otherEarningsNote: { type: String, trim: true, maxlength: 200 },
    otherDeductions: { type: Number, default: 0, min: 0 },
    otherDeductionsNote: { type: String, trim: true, maxlength: 200 },
    remarks: { type: String, trim: true, maxlength: 500 },
  },
  statement: {
    pendingSalary: {
      days: Number,
      calendarDays: Number,
      earnings: components,
      gross: Number,
      pf: Number,
      esi: Number,
      pt: Number,
      tds: Number,
      employer: { epf: Number, eps: Number, edli: Number, pfAdmin: Number, esi: Number },
    },
    leaveEncashment: { days: Number, rate: Number, amount: Number },
    gratuity: { eligible: Boolean, years: Number, wage: Number, amount: Number, capped: Boolean },
    noticePay: { type: { type: String }, days: Number, rate: Number, amount: Number },
    advanceRecovery: {
      amount: Number,
      items: [{ _id: false, advance: { type: Schema.Types.ObjectId, ref: 'SalaryAdvance' }, number: String, amount: Number }],
    },
    otherEarnings: Number,
    otherDeductions: Number,
    totalEarnings: Number,
    totalDeductions: Number,
    netPayable: Number,
  },
  notes: [String],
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
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
}, { timestamps: true });

// One live settlement per employee is checked on create; the register lists newest first.
finalSettlementSchema.index({ employee: 1, status: 1 });
finalSettlementSchema.index({ status: 1, createdAt: -1 });
// Pay runs skip employees settled on or before the month.
finalSettlementSchema.index({ lastWorkingDay: 1, status: 1 });

export default mongoose.model<IFinalSettlement>('FinalSettlement', finalSettlementSchema);
