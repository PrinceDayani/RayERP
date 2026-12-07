import mongoose, { Document, Schema } from 'mongoose';

export interface IAttendanceLocation {
  lat: number;
  lng: number;
  accuracy?: number;
  address?: string;
  isMocked: boolean;
  capturedAt: Date;
  // Set when the employee's work location has a geofence: metres from its centre, and whether the
  // fix was outside its radius even allowing for the fix's accuracy. Flagged for the approver only.
  distanceMeters?: number;
  outsideGeofence?: boolean;
}

export interface IAttendance extends Document {
  employee: mongoose.Types.ObjectId;
  // Project the day was worked against, when the site posting is known. Left
  // unset for office attendance that is not chargeable to one project.
  project?: mongoose.Types.ObjectId;
  date: Date;
  checkIn: Date;
  checkOut?: Date;
  checkInLocation?: IAttendanceLocation;
  checkOutLocation?: IAttendanceLocation;
  capturedOffline: boolean;
  // Client keys that make app retries safe: a repeat with the same key returns this record.
  checkInRequestId?: string;
  checkOutRequestId?: string;
  // Stamped photos sent with the check-in / check-out, relative to the private uploads root.
  checkInPhoto?: string;
  checkOutPhoto?: string;
  // Extra site photos taken after a check-in/out, each uploaded once under its own id
  sitePhotos?: { photoId: string; path: string; kind: 'checkin' | 'checkout'; uploadedAt: Date }[];
  breakTime: number;
  totalHours: number;
  status: 'present' | 'absent' | 'late' | 'half-day';
  notes?: string;
  // Approval system
  isManualEntry: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'auto-approved';
  requestedBy?: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedDate?: Date;
  rejectionReason?: string;
  // Card system integration
  cardEntryTime?: Date;
  cardExitTime?: Date;
  cardId?: string;
  entrySource: 'manual' | 'card' | 'system';
  createdAt: Date;
  updatedAt: Date;
}

const locationSchema = new Schema<IAttendanceLocation>({
  lat: { type: Number, required: true, min: -90, max: 90 },
  lng: { type: Number, required: true, min: -180, max: 180 },
  accuracy: { type: Number, min: 0 },
  address: { type: String, maxlength: 300 },
  isMocked: { type: Boolean, default: false },
  capturedAt: { type: Date, required: true },
  distanceMeters: { type: Number, min: 0 },
  outsideGeofence: Boolean
}, { _id: false });

const attendanceSchema = new Schema<IAttendance>({
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  date: { type: Date, required: true },
  checkIn: { type: Date, required: true },
  checkOut: Date,
  // Location is personal data: excluded by default, opted in only by self-service and approval queries.
  checkInLocation: { type: locationSchema, select: false },
  checkOutLocation: { type: locationSchema, select: false },
  // Check-in/out time came from the phone (recorded without network), not the server clock.
  capturedOffline: { type: Boolean, default: false },
  checkInRequestId: { type: String, maxlength: 64 },
  checkOutRequestId: { type: String, maxlength: 64 },
  checkInPhoto: { type: String, maxlength: 200 },
  checkOutPhoto: { type: String, maxlength: 200 },
  sitePhotos: {
    type: [{
      _id: false,
      photoId: { type: String, required: true, maxlength: 64 },
      path: { type: String, required: true, maxlength: 200 },
      kind: { type: String, enum: ['checkin', 'checkout'], required: true },
      uploadedAt: { type: Date, default: Date.now }
    }],
    default: undefined
  },
  breakTime: { type: Number, default: 0 },
  totalHours: { type: Number, default: 0 },
  status: { 
    type: String, 
    enum: ['present', 'absent', 'late', 'half-day'], 
    default: 'present' 
  },
  notes: String,
  // Approval system
  isManualEntry: { type: Boolean, default: false },
  approvalStatus: { 
    type: String, 
    enum: ['pending', 'approved', 'rejected', 'auto-approved'], 
    default: 'auto-approved' 
  },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'Employee' },
  approvedBy: { type: Schema.Types.ObjectId, ref: 'Employee' },
  approvedDate: Date,
  rejectionReason: String,
  // Card system integration
  cardEntryTime: Date,
  cardExitTime: Date,
  cardId: String,
  entrySource: { 
    type: String, 
    enum: ['manual', 'card', 'system'], 
    default: 'manual' 
  }
}, { timestamps: true });

attendanceSchema.index({ employee: 1, date: 1 }, { unique: true });
attendanceSchema.index({ approvalStatus: 1, date: -1 });
attendanceSchema.index({ project: 1, date: -1 });
attendanceSchema.index({ checkInRequestId: 1 }, { sparse: true });
attendanceSchema.index({ checkOutRequestId: 1 }, { sparse: true });

export default mongoose.model<IAttendance>('Attendance', attendanceSchema);