import mongoose, { Document, Schema } from 'mongoose';

export const PPE_ITEMS = ['helmet', 'shoes', 'harness', 'vest', 'gloves', 'goggles', 'other'] as const;

/** PPE handed to an employee. HR-side record: keyed to the Employee, issued by a User. */
export interface IPpeIssue extends Document {
  employee: mongoose.Types.ObjectId;
  item: (typeof PPE_ITEMS)[number];
  itemDescription?: string;
  quantity: number;
  size?: string;
  issueDate: Date;
  project?: mongoose.Types.ObjectId;
  issuedBy: mongoose.Types.ObjectId;
  remarks?: string;
  createdAt: Date;
  updatedAt: Date;
}

const ppeIssueSchema = new Schema<IPpeIssue>({
  employee: { type: Schema.Types.ObjectId, ref: 'Employee', required: true },
  item: { type: String, enum: PPE_ITEMS, required: true },
  itemDescription: { type: String, trim: true, maxlength: 120 },
  quantity: { type: Number, required: true, min: 1, max: 1000 },
  size: { type: String, trim: true, maxlength: 20 },
  issueDate: { type: Date, required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  issuedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  remarks: { type: String, trim: true, maxlength: 500 }
}, { timestamps: true });

ppeIssueSchema.index({ employee: 1, issueDate: -1 });
ppeIssueSchema.index({ issueDate: -1 });
ppeIssueSchema.index({ project: 1, issueDate: -1 });
ppeIssueSchema.index({ item: 1, issueDate: -1 });

export default mongoose.model<IPpeIssue>('PpeIssue', ppeIssueSchema);
