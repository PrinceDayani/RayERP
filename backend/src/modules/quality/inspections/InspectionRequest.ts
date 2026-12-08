import mongoose, { Document, Schema } from 'mongoose';
import { INSPECTION_TYPES } from '../itp/InspectionTestPlan';
import { IStoredFile, storedFileSchema } from '../shared/uploads';

export const INSPECTION_RESULTS = ['approved', 'approved_with_comments', 'rejected'] as const;
export const INSPECTION_STATUSES = ['requested', 'inspected', 'signed_off', 'cancelled'] as const;

/**
 * Request for inspection (RFI) against one ITP checkpoint. requested -> inspected (result recorded,
 * quality.inspect) -> signed_off (quality.approve, not by the person who recorded the result unless
 * admin); cancelled while still requested.
 */
export interface IInspectionRequest extends Document {
  rfiNumber: string;
  project: mongoose.Types.ObjectId;
  itp: mongoose.Types.ObjectId;
  checkpointId: mongoose.Types.ObjectId;
  checkpoint: {
    name: string;
    acceptanceCriteria: string;
    inspectionType: (typeof INSPECTION_TYPES)[number];
  };
  location: string;
  chainage?: string;
  requestedFor: Date;
  requestedBy: mongoose.Types.ObjectId;
  inspector?: mongoose.Types.ObjectId;
  notes?: string;
  status: (typeof INSPECTION_STATUSES)[number];
  result?: (typeof INSPECTION_RESULTS)[number];
  comments?: string;
  inspectedAt?: Date;
  inspectedBy?: mongoose.Types.ObjectId;
  signedOffBy?: mongoose.Types.ObjectId;
  signedOffAt?: Date;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  photos: IStoredFile[];
  ncr?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const inspectionRequestSchema = new Schema<IInspectionRequest>({
  rfiNumber: { type: String, required: true, unique: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  itp: { type: Schema.Types.ObjectId, ref: 'InspectionTestPlan', required: true },
  checkpointId: { type: Schema.Types.ObjectId, required: true },
  checkpoint: {
    name: { type: String, required: true },
    acceptanceCriteria: { type: String, required: true },
    inspectionType: { type: String, enum: INSPECTION_TYPES, required: true }
  },
  location: { type: String, required: true, trim: true, maxlength: 200 },
  chainage: { type: String, trim: true, maxlength: 100 },
  requestedFor: { type: Date, required: true },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  inspector: { type: Schema.Types.ObjectId, ref: 'User' },
  notes: { type: String, trim: true, maxlength: 1000 },
  status: { type: String, enum: INSPECTION_STATUSES, default: 'requested' },
  result: { type: String, enum: INSPECTION_RESULTS },
  comments: { type: String, trim: true, maxlength: 2000 },
  inspectedAt: Date,
  inspectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  signedOffBy: { type: Schema.Types.ObjectId, ref: 'User' },
  signedOffAt: Date,
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 500 },
  photos: { type: [storedFileSchema], default: [] },
  ncr: { type: Schema.Types.ObjectId, ref: 'NonConformanceReport' }
}, { timestamps: true });

inspectionRequestSchema.index({ project: 1, status: 1, requestedFor: -1 });
inspectionRequestSchema.index({ itp: 1, checkpointId: 1 });
inspectionRequestSchema.index({ inspector: 1, status: 1, requestedFor: 1 });
inspectionRequestSchema.index({ status: 1, requestedFor: -1 });
inspectionRequestSchema.index({ project: 1, inspectedAt: -1 });

export default mongoose.model<IInspectionRequest>('InspectionRequest', inspectionRequestSchema);
