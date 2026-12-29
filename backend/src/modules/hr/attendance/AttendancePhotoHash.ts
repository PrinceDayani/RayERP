import mongoose, { Schema } from 'mongoose';

/** The hash a stored attendance photo was marked with. Outlives the photo, so shared copies can still be checked. */
export interface IAttendancePhotoHash {
  attendance: mongoose.Types.ObjectId;
  employee: mongoose.Types.ObjectId;
  kind: 'checkin' | 'checkout';
  // Set on an extra site photo
  photoId?: string;
  // SHA-256 of the file the phone uploaded, and its part hidden in the pixels
  hash: string;
  mark: string;
  // SHA-256 of the marked file as stored: equal only for an untouched copy
  fileHash: string;
  createdAt: Date;
}

const attendancePhotoHashSchema = new Schema<IAttendancePhotoHash>({
  attendance: { type: Schema.Types.ObjectId, ref: 'Attendance', required: true },
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  kind: { type: String, enum: ['checkin', 'checkout'], required: true },
  photoId: { type: String, maxlength: 64 },
  hash: { type: String, required: true },
  mark: { type: String, required: true, index: true },
  fileHash: { type: String, required: true, index: true }
}, { timestamps: { createdAt: true, updatedAt: false } });

export default mongoose.model<IAttendancePhotoHash>('AttendancePhotoHash', attendancePhotoHashSchema);
