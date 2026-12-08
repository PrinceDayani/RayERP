import mongoose, { Document, Schema } from 'mongoose';

export const ADVANCE_STATUSES = ['pending', 'active', 'closed', 'cancelled'] as const;
export type AdvanceStatus = typeof ADVANCE_STATUSES[number];

export interface IAdvanceRecoveryEntry {
  source: 'payroll' | 'settlement';
  run?: mongoose.Types.ObjectId;
  settlement?: mongoose.Types.ObjectId;
  year: number;
  month: number;
  amount: number;
  at: Date;
}

// Salary advance or loan. pending -> active on disbursement (journal posted) -> closed once
// recovered in full. Each posted pay run recovers one instalment from the recovery month on.
export interface ISalaryAdvance extends Document {
  number: string;
  employee: mongoose.Types.ObjectId;
  type: 'advance' | 'loan';
  amount: number;
  purpose?: string;
  instalmentAmount: number;
  instalments: number;
  recoveryStartYear: number;
  recoveryStartMonth: number;
  status: AdvanceStatus;
  recoveredAmount: number;
  recoveries: IAdvanceRecoveryEntry[];
  disbursementDate?: Date;
  bankReference?: string;
  disbursedBy?: mongoose.Types.ObjectId;
  journalEntry?: mongoose.Types.ObjectId;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  reversalJournalEntry?: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const salaryAdvanceSchema = new Schema<ISalaryAdvance>({
  number: { type: String, required: true, unique: true },
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  type: { type: String, enum: ['advance', 'loan'], default: 'advance' },
  amount: { type: Number, required: true, min: 1 },
  purpose: { type: String, trim: true, maxlength: 300 },
  instalmentAmount: { type: Number, required: true, min: 1 },
  instalments: { type: Number, required: true, min: 1, max: 120 },
  recoveryStartYear: { type: Number, required: true, min: 2000, max: 2100 },
  recoveryStartMonth: { type: Number, required: true, min: 1, max: 12 },
  status: { type: String, enum: ADVANCE_STATUSES, default: 'pending' },
  recoveredAmount: { type: Number, default: 0, min: 0 },
  recoveries: [{
    _id: false,
    source: { type: String, enum: ['payroll', 'settlement'], required: true },
    run: { type: Schema.Types.ObjectId, ref: 'PayRun' },
    settlement: { type: Schema.Types.ObjectId, ref: 'FinalSettlement' },
    year: Number,
    month: Number,
    amount: Number,
    at: Date,
  }],
  disbursementDate: Date,
  bankReference: { type: String, trim: true, maxlength: 60 },
  disbursedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  reversalJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true });

// Pay runs read each employee's active advances; the register lists by status, newest first.
salaryAdvanceSchema.index({ employee: 1, status: 1 });
salaryAdvanceSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model<ISalaryAdvance>('SalaryAdvance', salaryAdvanceSchema);
