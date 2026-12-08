import mongoose, { Schema, Document, Types } from 'mongoose';

// Preventive service every N meter units (hours, or km for odometer equipment) or N days.
export interface IMaintenancePlan extends Document {
  equipment: Types.ObjectId;
  title: string;
  basis: 'meter' | 'days';
  interval: number;
  // YYYY-MM-DD
  lastDoneOn?: string;
  lastDoneMeter?: number;
  nextDueOn?: string | null;
  nextDueMeter?: number | null;
  active: boolean;
  notes?: string;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const planSchema = new Schema<IMaintenancePlan>(
  {
    equipment: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    title: { type: String, required: true, trim: true },
    basis: { type: String, enum: ['meter', 'days'], required: true },
    interval: { type: Number, required: true, min: 1 },
    lastDoneOn: { type: String },
    lastDoneMeter: { type: Number, min: 0 },
    nextDueOn: { type: String, default: null },
    nextDueMeter: { type: Number, default: null },
    active: { type: Boolean, default: true },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

planSchema.index({ equipment: 1, active: 1 });
planSchema.index({ active: 1, basis: 1, nextDueOn: 1 });

export default mongoose.model<IMaintenancePlan>('MaintenancePlan', planSchema);
