import mongoose, { Document, Schema } from 'mongoose';
import { IStoredFile, storedFileSchema } from '../modules/quality/shared/uploads';

export const INCIDENT_CATEGORIES = ['hazard', 'near_miss', 'injury', 'property_damage', 'other'] as const;
export const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
// open -> acknowledged -> investigating -> resolved -> closed. Leaders acknowledge and resolve from
// the field app; safety managers (safety.manage) investigate and close.
export const INCIDENT_STATUSES = ['open', 'acknowledged', 'investigating', 'resolved', 'closed'] as const;
// Set by the safety team after review; lost_time and fatal count as lost-time injuries (LTIFR).
export const INCIDENT_CLASSIFICATIONS = ['near_miss', 'first_aid', 'medical_treatment', 'lost_time', 'fatal', 'property_damage'] as const;
export const LOST_TIME_CLASSIFICATIONS = ['lost_time', 'fatal'] as const;

export interface IIncidentLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  address?: string;
}

export interface IInvestigationAction {
  _id: mongoose.Types.ObjectId;
  description: string;
  owner: mongoose.Types.ObjectId;
  dueDate: Date;
  status: 'open' | 'done';
  completedAt?: Date;
  completedBy?: mongoose.Types.ObjectId;
  note?: string;
}

export interface IIncidentInvestigation {
  investigator?: mongoose.Types.ObjectId;
  immediateCause?: string;
  rootCause?: string;
  findings?: string;
  actions: IInvestigationAction[];
  startedAt?: Date;
  completedAt?: Date;
}

/** A safety hazard or incident reported from site, escalated to the reporter's leader and management. */
export interface ISafetyIncident extends Document {
  reportedBy: mongoose.Types.ObjectId;
  project?: mongoose.Types.ObjectId;
  category: typeof INCIDENT_CATEGORIES[number];
  severity: typeof INCIDENT_SEVERITIES[number];
  description: string;
  occurredAt: Date;
  location?: IIncidentLocation;
  status: typeof INCIDENT_STATUSES[number];
  classification?: typeof INCIDENT_CLASSIFICATIONS[number];
  lostTimeDays?: number;
  photos: IStoredFile[];
  investigation?: IIncidentInvestigation;
  acknowledgedBy?: mongoose.Types.ObjectId;
  acknowledgedAt?: Date;
  resolvedBy?: mongoose.Types.ObjectId;
  resolvedAt?: Date;
  resolutionNote?: string;
  closedBy?: mongoose.Types.ObjectId;
  closedAt?: Date;
  closureNote?: string;
  clientRequestId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const locationSchema = new Schema<IIncidentLocation>({
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
  accuracy: { type: Number, min: 0 },
  address: { type: String, maxlength: 300 }
}, { _id: false });

const investigationActionSchema = new Schema<IInvestigationAction>({
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  dueDate: { type: Date, required: true },
  status: { type: String, enum: ['open', 'done'], default: 'open' },
  completedAt: Date,
  completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  note: { type: String, trim: true, maxlength: 1000 }
});

const investigationSchema = new Schema<IIncidentInvestigation>({
  investigator: { type: Schema.Types.ObjectId, ref: 'User' },
  immediateCause: { type: String, trim: true, maxlength: 2000 },
  rootCause: { type: String, trim: true, maxlength: 2000 },
  findings: { type: String, trim: true, maxlength: 4000 },
  actions: { type: [investigationActionSchema], default: [] },
  startedAt: Date,
  completedAt: Date
}, { _id: false });

const safetyIncidentSchema = new Schema<ISafetyIncident>({
  reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  category: { type: String, enum: INCIDENT_CATEGORIES, required: true },
  severity: { type: String, enum: INCIDENT_SEVERITIES, required: true },
  description: { type: String, required: true, trim: true, maxlength: 2000 },
  occurredAt: { type: Date, required: true },
  location: { type: locationSchema },
  status: { type: String, enum: INCIDENT_STATUSES, default: 'open' },
  classification: { type: String, enum: INCIDENT_CLASSIFICATIONS },
  lostTimeDays: { type: Number, min: 0, max: 6000 },
  photos: { type: [storedFileSchema], default: [] },
  investigation: { type: investigationSchema },
  acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  acknowledgedAt: Date,
  resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  resolvedAt: Date,
  resolutionNote: { type: String, trim: true, maxlength: 1000 },
  closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  closedAt: Date,
  closureNote: { type: String, trim: true, maxlength: 1000 },
  // Retry key the field app sends with a report, so a resend after a lost reply is not a second incident.
  clientRequestId: { type: String, maxlength: 64 }
}, { timestamps: true });

safetyIncidentSchema.index({ reportedBy: 1, createdAt: -1 });
safetyIncidentSchema.index({ status: 1, createdAt: -1 });
safetyIncidentSchema.index({ project: 1, occurredAt: -1 });
safetyIncidentSchema.index({ classification: 1, occurredAt: -1 });
safetyIncidentSchema.index({ clientRequestId: 1 }, { unique: true, sparse: true });
// Overdue investigation-action reminders.
safetyIncidentSchema.index({ 'investigation.actions.status': 1, 'investigation.actions.dueDate': 1 });

export default mongoose.model<ISafetyIncident>('SafetyIncident', safetyIncidentSchema);
