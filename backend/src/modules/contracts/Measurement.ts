import mongoose, { Document, Schema } from 'mongoose';

export type MeasurementScope = 'client' | 'subcontract';
export type MeasurementStatus = 'draft' | 'submitted' | 'verified' | 'rejected';

export interface IDimensionRow {
  description?: string;
  nos?: number;
  length?: number;
  breadth?: number;
  depth?: number;
  /** A deduction row (an opening, an overlap): its quantity is subtracted. */
  deduct?: boolean;
  quantity: number;
}

export interface IMeasurementPhoto {
  photoId: string;
  path: string;
  size: number;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
}

/**
 * One measurement book (MB) entry. Client entries measure a BOQ item and, once verified, drive
 * the item's executed quantity and client RA bills. Subcontract entries measure a work-order item
 * and feed subcontractor RA bills. boqItemId and woItemId are subdocument ids and are never regenerated.
 */
export interface IMeasurement extends Document {
  mbNumber: string;
  project: mongoose.Types.ObjectId;
  scope: MeasurementScope;
  boq?: mongoose.Types.ObjectId;
  boqItemId?: mongoose.Types.ObjectId;
  workOrder?: mongoose.Types.ObjectId;
  woItemId?: mongoose.Types.ObjectId;
  itemCode?: string;
  itemDescription: string;
  date: Date;
  location?: string;
  description?: string;
  dimensions: IDimensionRow[];
  directQuantity?: number;
  quantity: number;
  unit: string;
  photos: IMeasurementPhoto[];
  measuredBy: mongoose.Types.ObjectId;
  checkedBy?: mongoose.Types.ObjectId;
  status: MeasurementStatus;
  submittedBy?: mongoose.Types.ObjectId;
  submittedAt?: Date;
  verifiedAt?: Date;
  rejectedBy?: mongoose.Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  raBill?: mongoose.Types.ObjectId;
  subcontractBill?: mongoose.Types.ObjectId;
  remarks?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const dimensionSchema = new Schema<IDimensionRow>({
  description: { type: String, trim: true, maxlength: 200 },
  nos: { type: Number, min: 0 },
  length: { type: Number, min: 0 },
  breadth: { type: Number, min: 0 },
  depth: { type: Number, min: 0 },
  deduct: { type: Boolean, default: false },
  quantity: { type: Number, required: true, min: 0 }
}, { _id: false });

const photoSchema = new Schema<IMeasurementPhoto>({
  photoId: { type: String, required: true },
  path: { type: String, required: true },
  size: { type: Number, required: true, min: 0 },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, default: Date.now }
}, { _id: false });

const measurementSchema = new Schema<IMeasurement>({
  mbNumber: { type: String, required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  scope: { type: String, enum: ['client', 'subcontract'], required: true },
  boq: { type: Schema.Types.ObjectId, ref: 'BOQ' },
  boqItemId: { type: Schema.Types.ObjectId },
  workOrder: { type: Schema.Types.ObjectId, ref: 'WorkOrder' },
  woItemId: { type: Schema.Types.ObjectId },
  itemCode: { type: String, trim: true, maxlength: 60 },
  itemDescription: { type: String, required: true, trim: true, maxlength: 1000 },
  date: { type: Date, required: true },
  location: { type: String, trim: true, maxlength: 200 },
  description: { type: String, trim: true, maxlength: 1000 },
  dimensions: { type: [dimensionSchema], default: [] },
  directQuantity: { type: Number, min: 0 },
  quantity: { type: Number, required: true, min: 0 },
  unit: { type: String, required: true, trim: true, maxlength: 30 },
  photos: { type: [photoSchema], default: [] },
  measuredBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  checkedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  status: { type: String, enum: ['draft', 'submitted', 'verified', 'rejected'], default: 'draft' },
  submittedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  submittedAt: Date,
  verifiedAt: Date,
  rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  rejectedAt: Date,
  rejectionReason: { type: String, trim: true, maxlength: 500 },
  raBill: { type: Schema.Types.ObjectId, ref: 'RABill' },
  subcontractBill: { type: Schema.Types.ObjectId, ref: 'SubcontractBill' },
  remarks: { type: String, trim: true, maxlength: 1000 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

measurementSchema.index({ mbNumber: 1 }, { unique: true });
measurementSchema.index({ project: 1, status: 1, date: -1 });
measurementSchema.index({ project: 1, scope: 1, date: -1 });
measurementSchema.index({ boq: 1, boqItemId: 1, status: 1 });
measurementSchema.index({ workOrder: 1, woItemId: 1, status: 1 });
measurementSchema.index({ raBill: 1 });
measurementSchema.index({ subcontractBill: 1 });

export default mongoose.model<IMeasurement>('Measurement', measurementSchema);
