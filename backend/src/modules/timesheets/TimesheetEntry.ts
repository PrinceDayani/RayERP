import mongoose, { Document, Schema } from 'mongoose';

// Hours one person worked on a project (optionally a task) on one day.
export interface ITimesheetEntry extends Document {
  user: mongoose.Types.ObjectId;
  employee: mongoose.Types.ObjectId;
  date: Date;
  weekStart: Date;
  project: mongoose.Types.ObjectId;
  task?: mongoose.Types.ObjectId | null;
  hours: number;
  description: string;
  week: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const timesheetEntrySchema = new Schema<ITimesheetEntry>({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  // Days are stored like attendance days: midnight in APP_TIMEZONE.
  date: { type: Date, required: true },
  weekStart: { type: Date, required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  task: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
  hours: {
    type: Number,
    required: true,
    validate: {
      validator: (value: number) => value > 0 && value <= 24 && Number.isInteger(value * 4),
      message: 'hours must be more than 0 and at most 24, in steps of 0.25'
    }
  },
  description: { type: String, maxlength: 500, default: '' },
  week: { type: Schema.Types.ObjectId, ref: 'TimesheetWeek', required: true }
}, { timestamps: true });

timesheetEntrySchema.index({ user: 1, date: 1 });
timesheetEntrySchema.index({ project: 1, date: 1 });
timesheetEntrySchema.index({ week: 1 });
// Project report over a date range without a project filter.
timesheetEntrySchema.index({ date: 1 });

export default mongoose.model<ITimesheetEntry>('TimesheetEntry', timesheetEntrySchema);
