import mongoose, { Document, Schema } from 'mongoose';

// pending -> approved -> fulfilled (management) -> received (requester confirms delivery on site).
// The requester may cancel while pending, or confirm receipt once approved or fulfilled.
export const MATERIAL_REQUEST_STATUSES = ['pending', 'approved', 'rejected', 'fulfilled', 'cancelled', 'received'] as const;
export const MATERIAL_REQUEST_PRIORITIES = ['normal', 'urgent'] as const;

export interface IMaterialItem {
  name: string;
  quantity: number;
  unit?: string;
}

/** Materials or equipment a site asks for; management approves, then marks fulfilled. */
export interface IMaterialRequest extends Document {
  requestedBy: mongoose.Types.ObjectId;
  project?: mongoose.Types.ObjectId;
  items: IMaterialItem[];
  neededBy?: Date;
  priority: typeof MATERIAL_REQUEST_PRIORITIES[number];
  notes?: string;
  status: typeof MATERIAL_REQUEST_STATUSES[number];
  decidedBy?: mongoose.Types.ObjectId;
  decidedAt?: Date;
  decisionNote?: string;
  cancelledAt?: Date;
  receivedAt?: Date;
  receivedNote?: string;
  clientRequestId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IMaterialItem>({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  quantity: { type: Number, required: true, min: 0.01 },
  unit: { type: String, trim: true, maxlength: 20 }
}, { _id: false });

const materialRequestSchema = new Schema<IMaterialRequest>({
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  items: {
    type: [itemSchema],
    validate: { validator: (items: IMaterialItem[]) => items.length >= 1 && items.length <= 50, message: '1 to 50 items required' }
  },
  neededBy: Date,
  priority: { type: String, enum: MATERIAL_REQUEST_PRIORITIES, default: 'normal' },
  notes: { type: String, trim: true, maxlength: 1000 },
  status: { type: String, enum: MATERIAL_REQUEST_STATUSES, default: 'pending' },
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: Date,
  decisionNote: { type: String, trim: true, maxlength: 500 },
  cancelledAt: Date,
  receivedAt: Date,
  receivedNote: { type: String, trim: true, maxlength: 500 },
  // Retry key the field app sends with a request, so a resend after a lost reply is not a second request.
  clientRequestId: { type: String, maxlength: 64 }
}, { timestamps: true });

materialRequestSchema.index({ requestedBy: 1, createdAt: -1 });
materialRequestSchema.index({ status: 1, createdAt: -1 });
materialRequestSchema.index({ clientRequestId: 1 }, { unique: true, sparse: true });

export default mongoose.model<IMaterialRequest>('MaterialRequest', materialRequestSchema);
