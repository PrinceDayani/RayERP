import mongoose, { Document, Schema } from 'mongoose';

export const LABOUR_TRADES = ['mason', 'carpenter', 'bar-bender', 'helper', 'operator', 'other'] as const;
export type LabourTrade = typeof LABOUR_TRADES[number];

export interface ILabourRow {
  trade: LabourTrade;
  count: number;
  /** Hours worked per head that day. */
  hours: number;
  remarks?: string;
}

/** One subcontractor's labour headcount on one project for one day. */
export interface IContractLabour extends Document {
  project: mongoose.Types.ObjectId;
  subcontractor: mongoose.Types.ObjectId;
  workOrder?: mongoose.Types.ObjectId;
  /** Calendar day, YYYY-MM-DD. */
  date: string;
  rows: ILabourRow[];
  remarks?: string;
  recordedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const rowSchema = new Schema<ILabourRow>({
  trade: { type: String, enum: LABOUR_TRADES, required: true },
  count: { type: Number, required: true, min: 0, max: 10000 },
  hours: { type: Number, required: true, min: 0, max: 24 },
  remarks: { type: String, trim: true, maxlength: 200 }
}, { _id: false });

const contractLabourSchema = new Schema<IContractLabour>({
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  subcontractor: { type: Schema.Types.ObjectId, ref: 'Contact', required: true },
  workOrder: { type: Schema.Types.ObjectId, ref: 'WorkOrder' },
  date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
  rows: { type: [rowSchema], default: [] },
  remarks: { type: String, trim: true, maxlength: 500 },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

contractLabourSchema.index({ project: 1, subcontractor: 1, date: 1 }, { unique: true });
contractLabourSchema.index({ project: 1, date: -1 });

export default mongoose.model<IContractLabour>('ContractLabour', contractLabourSchema);
