import mongoose, { Document, Schema } from 'mongoose';

export const INSPECTION_TYPES = ['hold', 'witness', 'review'] as const;
export const ITP_STATUSES = ['draft', 'active', 'archived'] as const;

export interface IItpCheckpoint {
  _id: mongoose.Types.ObjectId;
  sequence: number;
  name: string;
  acceptanceCriteria: string;
  inspectionType: (typeof INSPECTION_TYPES)[number];
  responsibleParty: string;
  reference?: string;
}

/** Link to a BOQ line, kept as a snapshot: the BOQ itself is never changed from here. */
export interface IItpBoqLink {
  boq: mongoose.Types.ObjectId;
  itemId: mongoose.Types.ObjectId;
  itemCode: string;
  description: string;
}

/** Inspection & Test Plan for one activity of a project. */
export interface IInspectionTestPlan extends Document {
  itpNumber: string;
  project: mongoose.Types.ObjectId;
  title: string;
  activity: string;
  boqItem?: IItpBoqLink;
  specification?: string;
  checkpoints: IItpCheckpoint[];
  status: (typeof ITP_STATUSES)[number];
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const checkpointSchema = new Schema<IItpCheckpoint>({
  sequence: { type: Number, required: true, min: 1 },
  name: { type: String, required: true, trim: true, maxlength: 200 },
  acceptanceCriteria: { type: String, required: true, trim: true, maxlength: 1000 },
  inspectionType: { type: String, enum: INSPECTION_TYPES, required: true },
  responsibleParty: { type: String, required: true, trim: true, maxlength: 120 },
  reference: { type: String, trim: true, maxlength: 200 }
});

const boqLinkSchema = new Schema<IItpBoqLink>({
  boq: { type: Schema.Types.ObjectId, ref: 'BOQ', required: true },
  itemId: { type: Schema.Types.ObjectId, required: true },
  itemCode: { type: String, required: true },
  description: { type: String, required: true }
}, { _id: false });

const itpSchema = new Schema<IInspectionTestPlan>({
  itpNumber: { type: String, required: true, unique: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  activity: { type: String, required: true, trim: true, maxlength: 200 },
  boqItem: { type: boqLinkSchema },
  specification: { type: String, trim: true, maxlength: 300 },
  checkpoints: { type: [checkpointSchema], default: [] },
  status: { type: String, enum: ITP_STATUSES, default: 'draft' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

itpSchema.index({ project: 1, status: 1, createdAt: -1 });
itpSchema.index({ status: 1, createdAt: -1 });

export default mongoose.model<IInspectionTestPlan>('InspectionTestPlan', itpSchema);
