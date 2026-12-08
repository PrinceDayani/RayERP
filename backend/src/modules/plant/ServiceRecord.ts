import mongoose, { Schema, Document, Types } from 'mongoose';

export const SERVICE_TYPES = ['preventive', 'repair', 'breakdown', 'inspection', 'other'] as const;

export interface IServiceRecord extends Document {
  equipment: Types.ObjectId;
  plan?: Types.ObjectId | null;
  breakdown?: Types.ObjectId | null;
  // YYYY-MM-DD
  date: string;
  type: typeof SERVICE_TYPES[number];
  description?: string;
  meterReading?: number;
  cost: number;
  vendor?: Types.ObjectId | null;
  vendorName?: string;
  nextDueOn?: string | null;
  nextDueMeter?: number | null;
  createdBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const serviceSchema = new Schema<IServiceRecord>(
  {
    equipment: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    plan: { type: Schema.Types.ObjectId, ref: 'MaintenancePlan', default: null },
    breakdown: { type: Schema.Types.ObjectId, ref: 'EquipmentBreakdown', default: null },
    date: { type: String, required: true },
    type: { type: String, enum: SERVICE_TYPES, required: true },
    description: { type: String, trim: true },
    meterReading: { type: Number, min: 0 },
    cost: { type: Number, default: 0, min: 0 },
    vendor: { type: Schema.Types.ObjectId, ref: 'Contact', default: null },
    vendorName: { type: String, trim: true },
    nextDueOn: { type: String, default: null },
    nextDueMeter: { type: Number, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

serviceSchema.index({ equipment: 1, date: -1 });
serviceSchema.index({ date: -1 });
serviceSchema.index({ type: 1, date: -1 });
serviceSchema.index({ plan: 1 });

export default mongoose.model<IServiceRecord>('ServiceRecord', serviceSchema);
