import mongoose, { Document, Schema } from 'mongoose';
import { IStoredFile, storedFileSchema } from '../shared/uploads';

export const NCR_SOURCES = ['inspection', 'test', 'audit', 'observation'] as const;
export const NCR_SEVERITIES = ['minor', 'major', 'critical'] as const;
export const NCR_STATUSES = ['open', 'action_taken', 'verified', 'closed'] as const;
export const NCR_ACTION_TYPES = ['corrective', 'preventive'] as const;

export interface INcrAction {
  _id: mongoose.Types.ObjectId;
  type: (typeof NCR_ACTION_TYPES)[number];
  description: string;
  owner: mongoose.Types.ObjectId;
  dueDate: Date;
  status: 'open' | 'done';
  completedAt?: Date;
  completedBy?: mongoose.Types.ObjectId;
  note?: string;
}

/**
 * Non-conformance report. open -> action_taken (every action done) -> verified -> closed; closing
 * needs quality.approve and may not be done by the raiser unless admin.
 */
export interface INonConformanceReport extends Document {
  ncrNumber: string;
  project: mongoose.Types.ObjectId;
  source: (typeof NCR_SOURCES)[number];
  sourceId?: mongoose.Types.ObjectId;
  title: string;
  description: string;
  location?: string;
  severity: (typeof NCR_SEVERITIES)[number];
  rootCause?: string;
  actions: INcrAction[];
  photos: IStoredFile[];
  status: (typeof NCR_STATUSES)[number];
  raisedBy: mongoose.Types.ObjectId;
  actionTakenAt?: Date;
  verifiedBy?: mongoose.Types.ObjectId;
  verifiedAt?: Date;
  closedBy?: mongoose.Types.ObjectId;
  closedAt?: Date;
  closureNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const actionSchema = new Schema<INcrAction>({
  type: { type: String, enum: NCR_ACTION_TYPES, required: true },
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['open', 'done'], default: 'open' },
  completedAt: Date,
  completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  note: { type: String, trim: true, maxlength: 1000 }
});

const ncrSchema = new Schema<INonConformanceReport>({
  ncrNumber: { type: String, required: true, unique: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  source: { type: String, enum: NCR_SOURCES, required: true },
  sourceId: { type: Schema.Types.ObjectId },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, required: true, trim: true, maxlength: 4000 },
  location: { type: String, trim: true, maxlength: 200 },
  severity: { type: String, enum: NCR_SEVERITIES, required: true },
  rootCause: { type: String, trim: true, maxlength: 2000 },
  actions: { type: [actionSchema], default: [] },
  photos: { type: [storedFileSchema], default: [] },
  status: { type: String, enum: NCR_STATUSES, default: 'open' },
  raisedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  actionTakenAt: Date,
  verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  verifiedAt: Date,
  closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  closedAt: Date,
  closureNote: { type: String, trim: true, maxlength: 1000 }
}, { timestamps: true });

ncrSchema.index({ project: 1, status: 1, createdAt: -1 });
ncrSchema.index({ status: 1, createdAt: 1 });
ncrSchema.index({ source: 1, sourceId: 1 });
// Overdue-action reminders.
ncrSchema.index({ 'actions.status': 1, 'actions.dueDate': 1 });
ncrSchema.index({ 'actions.owner': 1, 'actions.status': 1 });

export default mongoose.model<INonConformanceReport>('NonConformanceReport', ncrSchema);
