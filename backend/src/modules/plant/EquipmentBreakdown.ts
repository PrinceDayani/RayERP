import mongoose, { Schema, Document, Types } from 'mongoose';

// Breakdown register. An open breakdown holds the equipment in "breakdown" status.
export interface IEquipmentBreakdown extends Document {
  equipment: Types.ObjectId;
  project?: Types.ObjectId | null;
  // YYYY-MM-DD
  reportedOn: string;
  description: string;
  cause?: string;
  status: 'open' | 'resolved';
  resolvedOn?: string;
  resolution?: string;
  repairCost?: number;
  reportedBy: Types.ObjectId;
  resolvedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const breakdownSchema = new Schema<IEquipmentBreakdown>(
  {
    equipment: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', default: null },
    reportedOn: { type: String, required: true },
    description: { type: String, required: true, trim: true },
    cause: { type: String, trim: true },
    status: { type: String, enum: ['open', 'resolved'], default: 'open' },
    resolvedOn: { type: String },
    resolution: { type: String, trim: true },
    repairCost: { type: Number, min: 0 },
    reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

breakdownSchema.index({ equipment: 1, status: 1, reportedOn: -1 });
breakdownSchema.index({ status: 1, reportedOn: -1 });
breakdownSchema.index({ project: 1, reportedOn: -1 });

export default mongoose.model<IEquipmentBreakdown>('EquipmentBreakdown', breakdownSchema);
