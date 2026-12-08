import mongoose, { Document, Schema } from 'mongoose';

/** Man-hours worked on a project in a month, entered by the safety team for LTIFR. */
export interface ISafetyManHours extends Document {
  project: mongoose.Types.ObjectId;
  /** YYYY-MM */
  month: string;
  manHours: number;
  averageWorkers?: number;
  notes?: string;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const safetyManHoursSchema = new Schema<ISafetyManHours>({
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  month: { type: String, required: true, match: /^\d{4}-(0[1-9]|1[0-2])$/ },
  manHours: { type: Number, required: true, min: 0, max: 100_000_000 },
  averageWorkers: { type: Number, min: 0, max: 100_000 },
  notes: { type: String, trim: true, maxlength: 500 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

safetyManHoursSchema.index({ project: 1, month: 1 }, { unique: true });
safetyManHoursSchema.index({ month: 1 });

export default mongoose.model<ISafetyManHours>('SafetyManHours', safetyManHoursSchema);
