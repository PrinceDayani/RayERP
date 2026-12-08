import mongoose, { Schema, Document, Types } from 'mongoose';

// Ledger of reminders already raised, keyed by item and due date, so the daily job notifies
// once per due date however often it runs.
export interface IPlantAlert extends Document {
  key: string;
  kind: 'service' | 'document';
  equipment: Types.ObjectId;
  due: string;
  recipients: number;
  createdAt: Date;
}

const alertSchema = new Schema<IPlantAlert>(
  {
    key: { type: String, required: true, unique: true },
    kind: { type: String, enum: ['service', 'document'], required: true },
    equipment: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    due: { type: String, required: true },
    recipients: { type: Number, default: 0 }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

alertSchema.index({ equipment: 1, createdAt: -1 });

export default mongoose.model<IPlantAlert>('PlantAlert', alertSchema);
