import mongoose, { Document, Schema } from 'mongoose';

export interface IIssueLine {
  item: mongoose.Types.ObjectId;
  quantity: number;
  rate: number;
  value: number;
  boqItem?: mongoose.Types.ObjectId;
  activity?: string;
}

/** Material issued from a store to project work (kind ISSUE), or returned from site to the store (kind RETURN). */
export interface IMaterialIssue extends Document {
  issueNumber: string;
  kind: 'ISSUE' | 'RETURN';
  store: mongoose.Types.ObjectId;
  project: mongoose.Types.ObjectId;
  date: Date;
  issuedTo?: string;
  remarks?: string;
  lines: IIssueLine[];
  totalValue: number;
  journalEntry?: mongoose.Types.ObjectId;
  status: 'posted' | 'cancelled';
  reversalJournalEntry?: mongoose.Types.ObjectId;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<IIssueLine>({
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  quantity: { type: Number, required: true, min: 0 },
  rate: { type: Number, required: true, min: 0 },
  value: { type: Number, required: true, min: 0 },
  boqItem: { type: Schema.Types.ObjectId },
  activity: { type: String, trim: true, maxlength: 200 }
}, { _id: true });

const materialIssueSchema = new Schema<IMaterialIssue>({
  issueNumber: { type: String, required: true },
  kind: { type: String, enum: ['ISSUE', 'RETURN'], required: true },
  store: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  date: { type: Date, required: true },
  issuedTo: { type: String, trim: true, maxlength: 120 },
  remarks: { type: String, trim: true, maxlength: 500 },
  lines: { type: [lineSchema], required: true },
  totalValue: { type: Number, default: 0 },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  status: { type: String, enum: ['posted', 'cancelled'], default: 'posted' },
  reversalJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

materialIssueSchema.index({ issueNumber: 1 }, { unique: true });
materialIssueSchema.index({ project: 1, date: -1 });
materialIssueSchema.index({ store: 1, date: -1 });
materialIssueSchema.index({ kind: 1, status: 1, date: -1 });

export default mongoose.model<IMaterialIssue>('MaterialIssue', materialIssueSchema);
