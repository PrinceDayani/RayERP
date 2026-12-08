import mongoose, { Document, Schema } from 'mongoose';

/** Mobilisation (or other) advance received from the client, recovered through RA bills. */
export interface IClientAdvance extends Document {
  project: mongoose.Types.ObjectId;
  date: Date;
  amount: number;
  bankReference?: string;
  remarks?: string;
  status: 'posted' | 'cancelled';
  journalEntry?: mongoose.Types.ObjectId;
  reversalJournalEntry?: mongoose.Types.ObjectId;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const clientAdvanceSchema = new Schema<IClientAdvance>({
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  date: { type: Date, required: true },
  amount: { type: Number, required: true, min: 0 },
  bankReference: { type: String, trim: true, maxlength: 100 },
  remarks: { type: String, trim: true, maxlength: 500 },
  status: { type: String, enum: ['posted', 'cancelled'], default: 'posted' },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  reversalJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

clientAdvanceSchema.index({ project: 1, status: 1, date: -1 });

export default mongoose.model<IClientAdvance>('ClientAdvance', clientAdvanceSchema);
