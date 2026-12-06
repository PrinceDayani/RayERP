import mongoose, { Document, Schema } from 'mongoose';

export const INCIDENT_CATEGORIES = ['hazard', 'near_miss', 'injury', 'property_damage', 'other'] as const;
export const INCIDENT_SEVERITIES = ['low', 'medium', 'high', 'critical'] as const;
export const INCIDENT_STATUSES = ['open', 'acknowledged', 'resolved'] as const;

export interface IIncidentLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  address?: string;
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
  acknowledgedBy?: mongoose.Types.ObjectId;
  acknowledgedAt?: Date;
  resolvedBy?: mongoose.Types.ObjectId;
  resolvedAt?: Date;
  resolutionNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const locationSchema = new Schema<IIncidentLocation>({
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
  accuracy: { type: Number, min: 0 },
  address: { type: String, maxlength: 300 }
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
  acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  acknowledgedAt: Date,
  resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  resolvedAt: Date,
  resolutionNote: { type: String, trim: true, maxlength: 1000 }
}, { timestamps: true });

safetyIncidentSchema.index({ reportedBy: 1, createdAt: -1 });
safetyIncidentSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model<ISafetyIncident>('SafetyIncident', safetyIncidentSchema);
