import mongoose, { Document, Schema } from 'mongoose';
import { IStoredFile, storedFileSchema } from '../../quality/shared/uploads';

export const AUDIT_TYPES = ['audit', 'inspection'] as const;
export const AUDIT_RESPONSES = ['compliant', 'non_compliant', 'not_applicable'] as const;

export interface IAuditAction {
  description: string;
  owner: mongoose.Types.ObjectId;
  dueDate: Date;
  status: 'open' | 'done';
  raisedBy: mongoose.Types.ObjectId;
  raisedAt: Date;
  completedAt?: Date;
  completedBy?: mongoose.Types.ObjectId;
  note?: string;
}

export interface IAuditItem {
  _id: mongoose.Types.ObjectId;
  category?: string;
  item: string;
  response?: (typeof AUDIT_RESPONSES)[number];
  observation?: string;
  /** Corrective action raised on a non-compliant item. */
  action?: IAuditAction;
}

/**
 * Safety audit or site inspection: a checklist answered compliant / non-compliant / not applicable,
 * observations with photos, and a score (compliant share of the answered, applicable items).
 */
export interface ISafetyAudit extends Document {
  auditNumber: string;
  project: mongoose.Types.ObjectId;
  type: (typeof AUDIT_TYPES)[number];
  title: string;
  auditDate: Date;
  area?: string;
  auditor: mongoose.Types.ObjectId;
  items: IAuditItem[];
  summary?: string;
  score?: number;
  status: 'draft' | 'completed';
  completedAt?: Date;
  photos: IAuditPhoto[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

type IAuditPhoto = IStoredFile & { item?: mongoose.Types.ObjectId };

const auditActionSchema = new Schema<IAuditAction>({
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['open', 'done'], default: 'open' },
  raisedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  raisedAt: { type: Date, required: true },
  completedAt: Date,
  completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  note: { type: String, trim: true, maxlength: 1000 }
}, { _id: false });

const auditItemSchema = new Schema<IAuditItem>({
  category: { type: String, trim: true, maxlength: 100 },
  item: { type: String, required: true, trim: true, maxlength: 300 },
  response: { type: String, enum: AUDIT_RESPONSES },
  observation: { type: String, trim: true, maxlength: 1000 },
  action: { type: auditActionSchema }
});

// A stored file, optionally tied to the checklist item it shows
const auditPhotoSchema = storedFileSchema.clone<Schema<IAuditPhoto>>();
auditPhotoSchema.add({ item: { type: Schema.Types.ObjectId } });

const safetyAuditSchema = new Schema<ISafetyAudit>({
  auditNumber: { type: String, required: true, unique: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  type: { type: String, enum: AUDIT_TYPES, default: 'audit' },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  auditDate: { type: Date, required: true },
  area: { type: String, trim: true, maxlength: 200 },
  auditor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  items: { type: [auditItemSchema], default: [] },
  summary: { type: String, trim: true, maxlength: 2000 },
  score: { type: Number, min: 0, max: 100 },
  status: { type: String, enum: ['draft', 'completed'], default: 'draft' },
  completedAt: Date,
  photos: { type: [auditPhotoSchema], default: [] },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

safetyAuditSchema.index({ project: 1, auditDate: -1 });
safetyAuditSchema.index({ status: 1, auditDate: -1 });
// Overdue corrective-action reminders.
safetyAuditSchema.index({ 'items.action.status': 1, 'items.action.dueDate': 1 });

export default mongoose.model<ISafetyAudit>('SafetyAudit', safetyAuditSchema);
