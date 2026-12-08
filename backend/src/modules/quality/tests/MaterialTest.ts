import mongoose, { Document, Schema } from 'mongoose';
import { IStoredFile, storedFileSchema } from '../shared/uploads';
import { TEST_KINDS, TestKind } from './MaterialTestType';

export const TEST_RESULTS = ['pending', 'pass', 'fail'] as const;

/**
 * One line of a test: a cube age ("7 days"), a sieve size, or the single reading of a simple test.
 * passed compares the average of the observed values with specMin / specMax.
 */
export interface ITestRow {
  _id: mongoose.Types.ObjectId;
  label: string;
  ageDays?: number;
  dueDate?: Date;
  specMin?: number;
  specMax?: number;
  observed: number[];
  average?: number;
  passed?: boolean;
  testedOn?: Date;
  recordedBy?: mongoose.Types.ObjectId;
  recordedAt?: Date;
}

/**
 * A material test on a sample. For cube tests the last (oldest-age) row decides the result and
 * earlier ages are indicative; for every other kind all rows must pass.
 */
export interface IMaterialTest extends Document {
  testNumber: string;
  project: mongoose.Types.ObjectId;
  kind: TestKind;
  testType?: mongoose.Types.ObjectId;
  title: string;
  sampleId: string;
  location?: string;
  unit: string;
  castDate?: Date;
  sampledOn?: Date;
  lab?: string;
  rows: ITestRow[];
  result: (typeof TEST_RESULTS)[number];
  report?: IStoredFile;
  remarks?: string;
  ncr?: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const testRowSchema = new Schema<ITestRow>({
  label: { type: String, required: true, trim: true, maxlength: 60 },
  ageDays: { type: Number, min: 1, max: 365 },
  dueDate: Date,
  specMin: Number,
  specMax: Number,
  observed: { type: [Number], default: [] },
  average: Number,
  passed: Boolean,
  testedOn: Date,
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  recordedAt: Date
});

const materialTestSchema = new Schema<IMaterialTest>({
  testNumber: { type: String, required: true, unique: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  kind: { type: String, enum: TEST_KINDS, required: true },
  testType: { type: Schema.Types.ObjectId, ref: 'MaterialTestType' },
  title: { type: String, required: true, trim: true, maxlength: 200 },
  sampleId: { type: String, required: true, trim: true, maxlength: 60 },
  location: { type: String, trim: true, maxlength: 200 },
  unit: { type: String, required: true, trim: true, maxlength: 30 },
  castDate: Date,
  sampledOn: Date,
  lab: { type: String, trim: true, maxlength: 120 },
  rows: { type: [testRowSchema], default: [] },
  result: { type: String, enum: TEST_RESULTS, default: 'pending' },
  report: { type: storedFileSchema },
  remarks: { type: String, trim: true, maxlength: 1000 },
  ncr: { type: Schema.Types.ObjectId, ref: 'NonConformanceReport' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

materialTestSchema.index({ project: 1, createdAt: -1 });
materialTestSchema.index({ project: 1, kind: 1, result: 1 });
materialTestSchema.index({ result: 1, createdAt: -1 });
// Due-date reminders: untested rows by due date.
materialTestSchema.index({ 'rows.dueDate': 1, 'rows.testedOn': 1 });

export default mongoose.model<IMaterialTest>('MaterialTest', materialTestSchema);
