import mongoose, { Document, Schema } from 'mongoose';

export const TEST_KINDS = [
  'concrete_cube',
  'slump',
  'soil_compaction',
  'steel_tensile',
  'aggregate_gradation',
  'bitumen_content',
  'other'
] as const;
export type TestKind = (typeof TEST_KINDS)[number];

/**
 * A named test the company runs, e.g. "M25 cube strength": its kind, unit, default specification
 * and, for cube tests, the ages in days at which cubes are crushed. Used to prefill new tests.
 */
export interface IMaterialTestType extends Document {
  name: string;
  kind: TestKind;
  unit: string;
  specMin?: number;
  specMax?: number;
  ageDays: number[];
  standard?: string;
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const materialTestTypeSchema = new Schema<IMaterialTestType>({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  kind: { type: String, enum: TEST_KINDS, required: true },
  unit: { type: String, required: true, trim: true, maxlength: 30 },
  specMin: Number,
  specMax: Number,
  ageDays: { type: [Number], default: [] },
  standard: { type: String, trim: true, maxlength: 120 },
  active: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

materialTestTypeSchema.index({ name: 1 }, { unique: true });
materialTestTypeSchema.index({ active: 1, kind: 1 });

export default mongoose.model<IMaterialTestType>('MaterialTestType', materialTestTypeSchema);
