import mongoose, { Document, Schema } from 'mongoose';
import { IAllowance } from './SalaryStructure';

export const PAYSLIP_STATUSES = ['computed', 'approved', 'posted', 'paid'] as const;
export type PayslipStatus = typeof PAYSLIP_STATUSES[number];

// From approval on, the month's figures are final: attendance and leave for it are locked.
export const LOCKED_PAYSLIP_STATUSES: PayslipStatus[] = ['approved', 'posted', 'paid'];

export interface IPayslipDays {
  calendarDays: number;
  employmentDays: number;
  weeklyOffs: number;
  holidays: number;
  workingDays: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  computedLopDays: number;
  offDaysWorked: number;
  lopDays: number;
  payableDays: number;
}

export interface IPayslipInputs {
  overtime: number;
  arrears: number;
  otherEarnings: number;
  otherDeductions: number;
  // Replaces the computed LOP days when set.
  lopOverride?: number | null;
  note?: string;
}

export interface IComponentAmounts {
  basic: number;
  da: number;
  hra: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowances: IAllowance[];
}

export interface IAdvanceRecovery {
  advance: mongoose.Types.ObjectId;
  number: string;
  amount: number;
}

export interface IAdvanceDue {
  advance: mongoose.Types.ObjectId;
  number: string;
  scheduled: number;
}

export interface IPayslip extends Document {
  run: mongoose.Types.ObjectId;
  runNumber: string;
  employee: mongoose.Types.ObjectId;
  year: number;
  month: number;
  status: PayslipStatus;
  employeeSnapshot: {
    employeeId: string;
    name: string;
    department?: string;
    designation?: string;
    location?: string;
    dateOfJoining?: Date;
    uan?: string;
    esiIpNumber?: string;
    bankName?: string;
    accountLast4?: string;
  };
  structure: mongoose.Types.ObjectId;
  // Contracted monthly figures from the salary structure.
  monthly: IComponentAmounts;
  monthlyGross: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  // Inputs to recalculation that are not re-read when manual inputs change.
  context: {
    ptState?: string;
    monthlyTds: number;
    epsEligible: boolean;
    advanceDue: IAdvanceDue[];
  };
  days: IPayslipDays;
  inputs: IPayslipInputs;
  earnings: IComponentAmounts & { overtime: number; arrears: number; otherEarnings: number };
  grossEarnings: number;
  statutory: {
    pfWages: number;
    epfWages: number;
    epsWages: number;
    edliWages: number;
    esiWages: number;
    esiCovered: boolean;
  };
  deductions: {
    pf: number;
    esi: number;
    pt: number;
    tds: number;
    advance: number;
    other: number;
  };
  advanceRecoveries: IAdvanceRecovery[];
  totalDeductions: number;
  netPay: number;
  employer: {
    epf: number;
    eps: number;
    edli: number;
    pfAdmin: number;
    esi: number;
  };
  notes: string[];
  createdAt: Date;
  updatedAt: Date;
}

const allowance = [{ _id: false, name: String, amount: Number }];

const componentFields = {
  basic: { type: Number, default: 0 },
  da: { type: Number, default: 0 },
  hra: { type: Number, default: 0 },
  conveyance: { type: Number, default: 0 },
  specialAllowance: { type: Number, default: 0 },
  otherAllowances: allowance,
};

const payslipSchema = new Schema<IPayslip>({
  run: { type: Schema.Types.ObjectId, ref: 'PayRun', required: true },
  runNumber: { type: String, required: true },
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  year: { type: Number, required: true },
  month: { type: Number, required: true },
  status: { type: String, enum: PAYSLIP_STATUSES, default: 'computed' },
  employeeSnapshot: {
    employeeId: String,
    name: String,
    department: String,
    designation: String,
    location: String,
    dateOfJoining: Date,
    uan: String,
    esiIpNumber: String,
    bankName: String,
    accountLast4: String,
  },
  structure: { type: Schema.Types.ObjectId, ref: 'SalaryStructure', required: true },
  monthly: componentFields,
  monthlyGross: { type: Number, default: 0 },
  pfApplicable: { type: Boolean, default: false },
  esiApplicable: { type: Boolean, default: false },
  context: {
    ptState: String,
    monthlyTds: { type: Number, default: 0 },
    epsEligible: { type: Boolean, default: true },
    advanceDue: [{
      _id: false,
      advance: { type: Schema.Types.ObjectId, ref: 'SalaryAdvance' },
      number: String,
      scheduled: Number,
    }],
  },
  days: {
    calendarDays: Number,
    employmentDays: Number,
    weeklyOffs: Number,
    holidays: Number,
    workingDays: Number,
    presentDays: Number,
    halfDays: Number,
    paidLeaveDays: Number,
    unpaidLeaveDays: Number,
    computedLopDays: Number,
    offDaysWorked: Number,
    lopDays: Number,
    payableDays: Number,
  },
  inputs: {
    overtime: { type: Number, default: 0, min: 0 },
    arrears: { type: Number, default: 0, min: 0 },
    otherEarnings: { type: Number, default: 0, min: 0 },
    otherDeductions: { type: Number, default: 0, min: 0 },
    lopOverride: { type: Number, default: null, min: 0 },
    note: { type: String, trim: true, maxlength: 200 },
  },
  earnings: {
    ...componentFields,
    overtime: { type: Number, default: 0 },
    arrears: { type: Number, default: 0 },
    otherEarnings: { type: Number, default: 0 },
  },
  grossEarnings: { type: Number, default: 0 },
  statutory: {
    pfWages: Number,
    epfWages: Number,
    epsWages: Number,
    edliWages: Number,
    esiWages: Number,
    esiCovered: Boolean,
  },
  deductions: {
    pf: { type: Number, default: 0 },
    esi: { type: Number, default: 0 },
    pt: { type: Number, default: 0 },
    tds: { type: Number, default: 0 },
    advance: { type: Number, default: 0 },
    other: { type: Number, default: 0 },
  },
  advanceRecoveries: [{
    _id: false,
    advance: { type: Schema.Types.ObjectId, ref: 'SalaryAdvance' },
    number: String,
    amount: Number,
  }],
  totalDeductions: { type: Number, default: 0 },
  netPay: { type: Number, default: 0 },
  employer: {
    epf: { type: Number, default: 0 },
    eps: { type: Number, default: 0 },
    edli: { type: Number, default: 0 },
    pfAdmin: { type: Number, default: 0 },
    esi: { type: Number, default: 0 },
  },
  notes: [String],
}, { timestamps: true });

// An employee is paid once a month, whichever run covers them.
payslipSchema.index({ employee: 1, year: 1, month: 1 }, { unique: true });
// Run grid, alphabetical.
payslipSchema.index({ run: 1, 'employeeSnapshot.name': 1 });
// Self-service and register: an employee's slips newest first, and a month across runs.
payslipSchema.index({ employee: 1, status: 1, year: -1, month: -1 });
payslipSchema.index({ year: -1, month: -1, status: 1 });
// Advance cancellation checks whether any slip recovers from it.
payslipSchema.index({ 'advanceRecoveries.advance': 1 });
// Structure edits are blocked once a final slip uses the revision.
payslipSchema.index({ structure: 1, status: 1 });

export default mongoose.model<IPayslip>('Payslip', payslipSchema);
