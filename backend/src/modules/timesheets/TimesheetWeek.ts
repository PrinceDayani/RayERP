import mongoose, { Document, Schema } from 'mongoose';

export const TIMESHEET_STATUSES = ['draft', 'submitted', 'approved', 'rejected'] as const;
export type TimesheetStatus = (typeof TIMESHEET_STATUSES)[number];

// One person's week (Monday to Sunday in APP_TIMEZONE). `user` is the operational identity;
// `employee` is kept only so reviewers can be found through the HR reporting lines.
export interface ITimesheetWeek extends Document {
  user: mongoose.Types.ObjectId;
  employee: mongoose.Types.ObjectId;
  weekStart: Date;
  totalHours: number;
  status: TimesheetStatus;
  submittedAt?: Date | null;
  decidedBy?: mongoose.Types.ObjectId | null;
  decidedAt?: Date | null;
  rejectionReason?: string | null;
  // Idempotency-Key of the submit that moved the week to `submitted`; a retry with it gets the week back.
  submitRequestId?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const timesheetWeekSchema = new Schema<ITimesheetWeek>({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  // Monday of the week, stored like attendance days: midnight in APP_TIMEZONE.
  weekStart: { type: Date, required: true },
  totalHours: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: TIMESHEET_STATUSES, default: 'draft' },
  submittedAt: { type: Date, default: null },
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  decidedAt: { type: Date, default: null },
  rejectionReason: { type: String, maxlength: 500, default: null },
  submitRequestId: { type: String, maxlength: 64, default: null }
}, { timestamps: true });

timesheetWeekSchema.index({ user: 1, weekStart: 1 }, { unique: true });
timesheetWeekSchema.index({ status: 1, weekStart: -1 });
timesheetWeekSchema.index({ employee: 1, status: 1, weekStart: -1 });

export default mongoose.model<ITimesheetWeek>('TimesheetWeek', timesheetWeekSchema);
