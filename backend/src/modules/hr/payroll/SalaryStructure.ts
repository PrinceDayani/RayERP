import mongoose, { Document, Schema } from 'mongoose';

export interface IAllowance {
  name: string;
  amount: number;
}

// One revision of an employee's monthly salary. The revision in force for a payroll month is the
// latest one whose effectiveFrom is on or before the first of that month; revisions start on the
// first of a month (a mid-month change is paid through arrears).
export interface ISalaryStructure extends Document {
  employee: mongoose.Types.ObjectId;
  // First day of the month, stored as UTC midnight of YYYY-MM-01.
  effectiveFrom: Date;
  basic: number;
  da: number;
  hra: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowances: IAllowance[];
  pfApplicable: boolean;
  esiApplicable: boolean;
  // ESIC insurance number, used by the ESI contribution file.
  esiIpNumber?: string;
  // State whose Professional Tax slabs apply; blank falls back to the work location's state.
  ptState?: string;
  remarks?: string;
  createdBy?: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const allowanceSchema = new Schema<IAllowance>({
  name: { type: String, required: true, trim: true, maxlength: 60 },
  amount: { type: Number, required: true, min: 0 },
}, { _id: false });

const salaryStructureSchema = new Schema<ISalaryStructure>({
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  effectiveFrom: { type: Date, required: true },
  basic: { type: Number, required: true, min: 0 },
  da: { type: Number, default: 0, min: 0 },
  hra: { type: Number, default: 0, min: 0 },
  conveyance: { type: Number, default: 0, min: 0 },
  specialAllowance: { type: Number, default: 0, min: 0 },
  otherAllowances: { type: [allowanceSchema], default: [] },
  pfApplicable: { type: Boolean, default: false },
  esiApplicable: { type: Boolean, default: false },
  esiIpNumber: { type: String, trim: true, maxlength: 20 },
  ptState: { type: String, trim: true, maxlength: 60 },
  remarks: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
}, { timestamps: true });

// One revision per employee per month; "in force for month X" reads newest first.
salaryStructureSchema.index({ employee: 1, effectiveFrom: -1 }, { unique: true });

export default mongoose.model<ISalaryStructure>('SalaryStructure', salaryStructureSchema);
