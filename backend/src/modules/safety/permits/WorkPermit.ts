import mongoose, { Document, Schema } from 'mongoose';

export const PERMIT_TYPES = ['hot_work', 'work_at_height', 'confined_space', 'excavation', 'electrical', 'lifting'] as const;
export const PERMIT_STATUSES = ['requested', 'approved', 'active', 'closed', 'cancelled'] as const;
/** Statuses in which a permit is still open. */
export const OPEN_PERMIT_STATUSES = ['requested', 'approved', 'active'] as const;

export interface IPermitPrecaution {
  _id: mongoose.Types.ObjectId;
  item: string;
  checked: boolean;
  checkedBy?: mongoose.Types.ObjectId;
  checkedAt?: Date;
}

/**
 * Permit to work. requested -> approved (safety.manage) -> active (every precaution checked) ->
 * closed; cancelled from any open state.
 */
export interface IWorkPermit extends Document {
  ptwNumber: string;
  project: mongoose.Types.ObjectId;
  type: (typeof PERMIT_TYPES)[number];
  location: string;
  workDescription: string;
  validFrom: Date;
  validTo: Date;
  requestedBy: mongoose.Types.ObjectId;
  issuedBy?: mongoose.Types.ObjectId;
  receiver: mongoose.Types.ObjectId;
  workerCount?: number;
  precautions: IPermitPrecaution[];
  status: (typeof PERMIT_STATUSES)[number];
  approvedAt?: Date;
  approvalNote?: string;
  activatedAt?: Date;
  closedBy?: mongoose.Types.ObjectId;
  closedAt?: Date;
  closureNote?: string;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  /** Last time the daily job flagged this permit as open past its validity. */
  expiryFlaggedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const precautionSchema = new Schema<IPermitPrecaution>({
  item: { type: String, required: true, trim: true, maxlength: 300 },
  checked: { type: Boolean, default: false },
  checkedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  checkedAt: Date
});

const workPermitSchema = new Schema<IWorkPermit>({
  ptwNumber: { type: String, required: true, unique: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  type: { type: String, enum: PERMIT_TYPES, required: true },
  location: { type: String, required: true, trim: true, maxlength: 200 },
  workDescription: { type: String, required: true, trim: true, maxlength: 2000 },
  validFrom: { type: Date, required: true },
  validTo: { type: Date, required: true },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  issuedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  receiver: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  workerCount: { type: Number, min: 1, max: 1000 },
  precautions: { type: [precautionSchema], default: [] },
  status: { type: String, enum: PERMIT_STATUSES, default: 'requested' },
  approvedAt: Date,
  approvalNote: { type: String, trim: true, maxlength: 1000 },
  activatedAt: Date,
  closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  closedAt: Date,
  closureNote: { type: String, trim: true, maxlength: 1000 },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 500 },
  expiryFlaggedAt: Date
}, { timestamps: true });

workPermitSchema.index({ project: 1, status: 1, validFrom: -1 });
workPermitSchema.index({ status: 1, validTo: 1 });
workPermitSchema.index({ receiver: 1, status: 1 });

export default mongoose.model<IWorkPermit>('WorkPermit', workPermitSchema);
