import mongoose, { Document, Schema } from 'mongoose';
import { IStoredFile, storedFileSchema } from '../../quality/shared/uploads';

/** An attendee: an Employee record where one exists, otherwise a name (e.g. a subcontractor's worker). */
export interface IToolboxAttendee {
  employee?: mongoose.Types.ObjectId;
  name: string;
}

export interface IToolboxTalk extends Document {
  tbtNumber: string;
  project: mongoose.Types.ObjectId;
  date: Date;
  topic: string;
  location?: string;
  conductedBy: mongoose.Types.ObjectId;
  durationMinutes?: number;
  attendeeCount: number;
  attendees: IToolboxAttendee[];
  notes?: string;
  photos: IStoredFile[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const attendeeSchema = new Schema<IToolboxAttendee>({
  employee: { type: Schema.Types.ObjectId, ref: 'Employee' },
  name: { type: String, required: true, trim: true, maxlength: 120 }
}, { _id: false });

const toolboxTalkSchema = new Schema<IToolboxTalk>({
  tbtNumber: { type: String, required: true, unique: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  date: { type: Date, required: true },
  topic: { type: String, required: true, trim: true, maxlength: 200 },
  location: { type: String, trim: true, maxlength: 200 },
  conductedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  durationMinutes: { type: Number, min: 1, max: 600 },
  attendeeCount: { type: Number, required: true, min: 1, max: 5000 },
  attendees: { type: [attendeeSchema], default: [] },
  notes: { type: String, trim: true, maxlength: 2000 },
  photos: { type: [storedFileSchema], default: [] },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

toolboxTalkSchema.index({ project: 1, date: -1 });
toolboxTalkSchema.index({ date: -1 });
toolboxTalkSchema.index({ 'attendees.employee': 1, date: -1 });

export default mongoose.model<IToolboxTalk>('ToolboxTalk', toolboxTalkSchema);
