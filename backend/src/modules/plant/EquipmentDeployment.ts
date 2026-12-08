import mongoose, { Schema, Document, Types } from 'mongoose';

// Equipment on a project for a span of days. Spans of one machine never overlap; toDate is
// null while the deployment is open-ended.
export interface IEquipmentDeployment extends Document {
  equipment: Types.ObjectId;
  project: Types.ObjectId;
  site?: string;
  // YYYY-MM-DD
  fromDate: string;
  toDate?: string | null;
  status: 'active' | 'released';
  remarks?: string;
  deployedBy: Types.ObjectId;
  releasedBy?: Types.ObjectId;
  releasedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const deploymentSchema = new Schema<IEquipmentDeployment>(
  {
    equipment: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    site: { type: String, trim: true },
    fromDate: { type: String, required: true },
    toDate: { type: String, default: null },
    status: { type: String, enum: ['active', 'released'], default: 'active' },
    remarks: { type: String, trim: true },
    deployedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    releasedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    releasedAt: { type: Date }
  },
  { timestamps: true }
);

deploymentSchema.index({ equipment: 1, fromDate: -1 });
deploymentSchema.index({ project: 1, status: 1, fromDate: -1 });
deploymentSchema.index({ status: 1, fromDate: -1 });

export default mongoose.model<IEquipmentDeployment>('EquipmentDeployment', deploymentSchema);
