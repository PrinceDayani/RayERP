import mongoose, { Document, Model, Schema } from 'mongoose';
import { LEAVE_TYPES, LeaveType } from '../leave/Leave';

// Professional Tax slab for one state. Gross from fromAmount to toAmount (inclusive; no toAmount
// means no upper limit) pays monthlyTax, or februaryTax in February where the state collects the
// year's balance then. Slabs are entered by an administrator; none are shipped.
export interface IPtSlab {
  state: string;
  fromAmount: number;
  toAmount?: number | null;
  monthlyTax: number;
  februaryTax?: number | null;
}

export interface IPfRates {
  employeeRate: number;
  employerRate: number;
  epsRate: number;
  wageCeiling: number;
  // EPF on the actual PF wages instead of the ceiling. EPS and EDLI stay capped at the ceiling.
  computeOnActualBasic: boolean;
  edliRate: number;
  adminChargesRate: number;
  // Members at or above this age no longer contribute to EPS; the whole employer share goes to EPF.
  epsAgeLimit: number;
}

export interface IEsiRates {
  employeeRate: number;
  employerRate: number;
  // Covered while the contracted monthly gross is at or below this.
  wageCeiling: number;
}

export interface ISettlementRules {
  encashmentDivisor: number;
  gratuityDays: number;
  gratuityDivisor: number;
  gratuityMinYears: number;
  gratuityCap: number;
  noticePayDivisor: number;
}

export interface IPayrollSettings extends Document {
  pf: IPfRates;
  esi: IEsiRates;
  ptSlabs: IPtSlab[];
  // Approved leave of these types is loss of pay; every other leave type is paid.
  unpaidLeaveTypes: LeaveType[];
  // How a working day with no approved attendance and no leave is treated.
  unmarkedDays: 'lop' | 'present';
  settlement: ISettlementRules;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

interface IPayrollSettingsModel extends Model<IPayrollSettings> {
  getSettings(): Promise<IPayrollSettings>;
  invalidateCache(): void;
}

const ptSlabSchema = new Schema<IPtSlab>({
  state: { type: String, required: true, trim: true, maxlength: 60 },
  fromAmount: { type: Number, required: true, min: 0 },
  toAmount: { type: Number, min: 0, default: null },
  monthlyTax: { type: Number, required: true, min: 0 },
  februaryTax: { type: Number, min: 0, default: null },
}, { _id: false });

// Defaults follow the EPF & MP Act, ESI Act and Payment of Gratuity Act rates in force.
const payrollSettingsSchema = new Schema<IPayrollSettings>({
  pf: {
    employeeRate: { type: Number, default: 12, min: 0, max: 100 },
    employerRate: { type: Number, default: 12, min: 0, max: 100 },
    epsRate: { type: Number, default: 8.33, min: 0, max: 100 },
    wageCeiling: { type: Number, default: 15000, min: 0 },
    computeOnActualBasic: { type: Boolean, default: false },
    edliRate: { type: Number, default: 0.5, min: 0, max: 100 },
    adminChargesRate: { type: Number, default: 0.5, min: 0, max: 100 },
    epsAgeLimit: { type: Number, default: 58, min: 0, max: 100 },
  },
  esi: {
    employeeRate: { type: Number, default: 0.75, min: 0, max: 100 },
    employerRate: { type: Number, default: 3.25, min: 0, max: 100 },
    wageCeiling: { type: Number, default: 21000, min: 0 },
  },
  ptSlabs: { type: [ptSlabSchema], default: [] },
  unpaidLeaveTypes: { type: [{ type: String, enum: LEAVE_TYPES }], default: [] },
  unmarkedDays: { type: String, enum: ['lop', 'present'], default: 'lop' },
  settlement: {
    encashmentDivisor: { type: Number, default: 26, min: 1, max: 31 },
    gratuityDays: { type: Number, default: 15, min: 0, max: 31 },
    gratuityDivisor: { type: Number, default: 26, min: 1, max: 31 },
    gratuityMinYears: { type: Number, default: 5, min: 0, max: 50 },
    gratuityCap: { type: Number, default: 2000000, min: 0 },
    noticePayDivisor: { type: Number, default: 30, min: 1, max: 31 },
  },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

let cached: { settings: IPayrollSettings; expires: number } | null = null;
const CACHE_TTL_MS = 60000;

payrollSettingsSchema.statics.getSettings = async function (): Promise<IPayrollSettings> {
  if (cached && cached.expires > Date.now()) return cached.settings;
  const settings = await this.findOneAndUpdate(
    {},
    { $setOnInsert: {} },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
  cached = { settings, expires: Date.now() + CACHE_TTL_MS };
  return settings;
};

payrollSettingsSchema.statics.invalidateCache = function (): void {
  cached = null;
};

export default mongoose.model<IPayrollSettings, IPayrollSettingsModel>('PayrollSettings', payrollSettingsSchema);
