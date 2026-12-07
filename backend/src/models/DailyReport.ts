import mongoose, { Document, Schema } from 'mongoose';

// Site diary vocabularies. Every site-diary field is optional so reports filed before they
// existed (and older field-app builds that never send them) stay valid.
export const WEATHER_CONDITIONS = ['clear', 'cloudy', 'rain', 'heavy-rain', 'other'] as const;
export const MANPOWER_TRADES = [
  'mason', 'carpenter', 'bar-bender', 'helper', 'operator', 'supervisor', 'engineer', 'other'
] as const;
export const HINDRANCE_CAUSES = ['client', 'weather', 'material', 'labour', 'equipment', 'design', 'other'] as const;
export const MAX_REPORT_PHOTOS = 5;

// Clock time within the report day, 24-hour "HH:mm".
export const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const minutesOfDay = (time: string): number => {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
};

export interface IActivity {
  description: string;
  category: 'construction' | 'procurement' | 'design' | 'inspection' | 'administrative' | 'other';
  hoursSpent: number;
  quantityCompleted?: string;
  attachments?: string[];
  // Site-reported progress against a BOQ item. Not a measured quantity: measurement-book entries
  // (modules/contracts) are the verified figures, and DPRs never update BOQ executed quantities.
  boqId?: mongoose.Types.ObjectId;
  boqItemId?: mongoose.Types.ObjectId;
  quantityDone?: number;
  unit?: string;
}

export interface IBlocker {
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  isResolved: boolean;
  resolvedAt?: Date;
  resolvedBy?: mongoose.Types.ObjectId;
}

export interface IReportFinancials {
  paymentsProcessed: number;
  invoicesReceived: number;
  vendor?: string;
  paymentReference?: string;
}

export interface IWeather {
  condition: typeof WEATHER_CONDITIONS[number];
  remarks?: string;
}

export interface IManpowerRow {
  trade: typeof MANPOWER_TRADES[number];
  ownCount: number;
  subcontractorCount: number;
  subcontractor?: mongoose.Types.ObjectId;
}

export interface IEquipmentRow {
  name?: string;
  equipmentId?: mongoose.Types.ObjectId;
  workingHours: number;
  idleHours: number;
}

export interface IMaterialRow {
  item: string;
  quantity: number;
  unit: string;
}

export interface IHindrance {
  description: string;
  fromTime: string;
  toTime: string;
  cause: typeof HINDRANCE_CAUSES[number];
  durationMinutes: number;
}

export interface IVisitor {
  name: string;
  organization?: string;
  purpose?: string;
  timeIn?: string;
  timeOut?: string;
}

export interface IReportPhoto {
  _id: mongoose.Types.ObjectId;
  path: string;
  mimeType: string;
  size: number;
  takenAt?: Date;
  lat?: number;
  lng?: number;
  accuracy?: number;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
  requestId?: string;
}

export interface IDailyReport extends Document {
  reportedBy: mongoose.Types.ObjectId;
  project: mongoose.Types.ObjectId;
  reportDate: Date;
  reportType: 'daily' | 'weekly' | 'milestone';
  activities: IActivity[];
  financials?: IReportFinancials;
  blockers: IBlocker[];
  nextSteps: string[];
  notes?: string;
  weather?: IWeather;
  siteConditions?: string;
  manpower: IManpowerRow[];
  equipmentOnSite: IEquipmentRow[];
  materialsReceived: IMaterialRow[];
  materialsConsumed: IMaterialRow[];
  hindrances: IHindrance[];
  visitorLog: IVisitor[];
  safetyObservations?: string;
  photos: IReportPhoto[];
  clientRequestId?: string;
  status: 'draft' | 'submitted' | 'acknowledged';
  acknowledgedBy?: mongoose.Types.ObjectId;
  acknowledgedAt?: Date;
  totalHours: number;
  customFieldValues?: Map<string, any>;
  templateVersion?: number;
  createdAt: Date;
  updatedAt: Date;
}

const activitySchema = new Schema({
  description: { type: String, required: true },
  category: {
    type: String,
    enum: ['construction', 'procurement', 'design', 'inspection', 'administrative', 'other'],
    default: 'other'
  },
  hoursSpent: { type: Number, required: true, min: 0 },
  quantityCompleted: { type: String },
  attachments: [{ type: String }],
  boqId: { type: Schema.Types.ObjectId, ref: 'BOQ' },
  boqItemId: { type: Schema.Types.ObjectId },
  quantityDone: { type: Number, min: 0 },
  unit: { type: String, trim: true }
}, { _id: true });

const blockerSchema = new Schema({
  description: { type: String, required: true },
  severity: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium'
  },
  isResolved: { type: Boolean, default: false },
  resolvedAt: { type: Date },
  resolvedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { _id: true });

const reportFinancialsSchema = new Schema({
  paymentsProcessed: { type: Number, default: 0 },
  invoicesReceived: { type: Number, default: 0 },
  vendor: { type: String },
  paymentReference: { type: String }
}, { _id: false });

const weatherSchema = new Schema({
  condition: { type: String, enum: WEATHER_CONDITIONS, required: true },
  remarks: { type: String, trim: true }
}, { _id: false });

const manpowerSchema = new Schema({
  trade: { type: String, enum: MANPOWER_TRADES, required: true },
  ownCount: { type: Number, min: 0, default: 0 },
  subcontractorCount: { type: Number, min: 0, default: 0 },
  subcontractor: { type: Schema.Types.ObjectId, ref: 'Contact' }
}, { _id: true });

const equipmentRowSchema = new Schema({
  name: { type: String, trim: true },
  equipmentId: { type: Schema.Types.ObjectId, ref: 'Equipment' },
  workingHours: { type: Number, min: 0, max: 24, default: 0 },
  idleHours: { type: Number, min: 0, max: 24, default: 0 }
}, { _id: true });

const materialRowSchema = new Schema({
  item: { type: String, required: true, trim: true },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, required: true, trim: true }
}, { _id: true });

const hindranceSchema = new Schema({
  description: { type: String, required: true, trim: true },
  fromTime: { type: String, required: true, match: CLOCK_TIME },
  toTime: { type: String, required: true, match: CLOCK_TIME },
  cause: { type: String, enum: HINDRANCE_CAUSES, required: true },
  durationMinutes: { type: Number, min: 0, default: 0 }
}, { _id: true });

const visitorSchema = new Schema({
  name: { type: String, required: true, trim: true },
  organization: { type: String, trim: true },
  purpose: { type: String, trim: true },
  timeIn: { type: String, match: CLOCK_TIME },
  timeOut: { type: String, match: CLOCK_TIME }
}, { _id: true });

// Stamped site photos. `path` is relative to the private uploads root (never statically served);
// read back only through the authenticated photo endpoint.
const reportPhotoSchema = new Schema({
  path: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true, min: 0 },
  // When and where the photo was taken (the phone's record), not when it reached the server.
  takenAt: { type: Date },
  lat: { type: Number, min: -90, max: 90 },
  lng: { type: Number, min: -180, max: 180 },
  accuracy: { type: Number, min: 0 },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: Date.now },
  requestId: { type: String }
}, { _id: true });

const dailyReportSchema = new Schema<IDailyReport>({
  reportedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  reportDate: { type: Date, required: true },
  reportType: {
    type: String,
    enum: ['daily', 'weekly', 'milestone'],
    default: 'daily'
  },
  activities: [activitySchema],
  financials: { type: reportFinancialsSchema },
  blockers: [blockerSchema],
  nextSteps: [{ type: String }],
  notes: { type: String },
  weather: { type: weatherSchema },
  siteConditions: { type: String, trim: true },
  manpower: [manpowerSchema],
  equipmentOnSite: [equipmentRowSchema],
  materialsReceived: [materialRowSchema],
  materialsConsumed: [materialRowSchema],
  hindrances: [hindranceSchema],
  visitorLog: [visitorSchema],
  safetyObservations: { type: String, trim: true },
  photos: {
    type: [reportPhotoSchema],
    validate: {
      validator: (photos: unknown[]) => photos.length <= MAX_REPORT_PHOTOS,
      message: `A report can hold at most ${MAX_REPORT_PHOTOS} photos`
    }
  },
  // Retry key the field app sends with a submission, so a resend after a lost reply gets the
  // report it already created instead of a duplicate-date refusal.
  clientRequestId: { type: String, maxlength: 64 },
  status: {
    type: String,
    enum: ['draft', 'submitted', 'acknowledged'],
    default: 'draft'
  },
  acknowledgedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  acknowledgedAt: { type: Date },
  totalHours: { type: Number, default: 0 },
  customFieldValues: { type: Map, of: Schema.Types.Mixed },
  templateVersion: { type: Number }
}, { timestamps: true });

dailyReportSchema.pre('save', function (next) {
  // Auto-calculate totalHours
  if (this.activities && this.activities.length > 0) {
    this.totalHours = this.activities.reduce((sum, act) => sum + (act.hoursSpent || 0), 0);
  }
  // Hindrance duration feeds the monthly hindrance-hours summary.
  for (const h of this.hindrances || []) {
    if (CLOCK_TIME.test(h.fromTime) && CLOCK_TIME.test(h.toTime)) {
      h.durationMinutes = Math.max(0, minutesOfDay(h.toTime) - minutesOfDay(h.fromTime));
    }
  }
  next();
});

// Indexes
dailyReportSchema.index({ project: 1, reportDate: -1 });
dailyReportSchema.index({ reportedBy: 1, reportDate: -1 });
dailyReportSchema.index({ project: 1, reportedBy: 1, reportDate: 1 }, { unique: true });
dailyReportSchema.index({ project: 1, status: 1 });
dailyReportSchema.index({ reportDate: -1 });
dailyReportSchema.index({ clientRequestId: 1 }, { unique: true, sparse: true });

export default mongoose.model<IDailyReport>('DailyReport', dailyReportSchema);
