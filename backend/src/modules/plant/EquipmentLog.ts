import mongoose, { Schema, Document, Types } from 'mongoose';

export const LOG_STATUSES = ['submitted', 'approved', 'rejected'] as const;

// One logbook entry per machine per day. Working hours come from the hour meter; for
// odometer equipment the distance comes from the readings and working hours are entered.
export interface IEquipmentLog extends Document {
  equipment: Types.ObjectId;
  deployment: Types.ObjectId;
  project: Types.ObjectId;
  // YYYY-MM-DD
  date: string;
  meterUnit: 'hours' | 'km';
  meterStart: number;
  meterEnd: number;
  workingHours: number;
  distanceKm?: number;
  idleHours: number;
  breakdownHours: number;
  fuelLitres: number;
  fuelCost: number;
  operator?: { employee?: Types.ObjectId | null; name?: string };
  remarks?: string;
  status: typeof LOG_STATUSES[number];
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  rejectedBy?: Types.ObjectId;
  rejectedAt?: Date;
  rejectionReason?: string;
  fuelJournalEntry?: Types.ObjectId | null;
  hireBill?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const logSchema = new Schema<IEquipmentLog>(
  {
    equipment: { type: Schema.Types.ObjectId, ref: 'Equipment', required: true },
    deployment: { type: Schema.Types.ObjectId, ref: 'EquipmentDeployment', required: true },
    project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
    date: { type: String, required: true },
    meterUnit: { type: String, enum: ['hours', 'km'], required: true },
    meterStart: { type: Number, required: true, min: 0 },
    meterEnd: { type: Number, required: true, min: 0 },
    workingHours: { type: Number, required: true, min: 0, max: 24 },
    distanceKm: { type: Number, min: 0 },
    idleHours: { type: Number, default: 0, min: 0, max: 24 },
    breakdownHours: { type: Number, default: 0, min: 0, max: 24 },
    fuelLitres: { type: Number, default: 0, min: 0 },
    fuelCost: { type: Number, default: 0, min: 0 },
    operator: {
      employee: { type: Schema.Types.ObjectId, ref: 'Employee', default: null },
      name: { type: String, trim: true }
    },
    remarks: { type: String, trim: true },
    status: { type: String, enum: LOG_STATUSES, default: 'submitted' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: { type: Date },
    rejectedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
    fuelJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry', default: null },
    hireBill: { type: Schema.Types.ObjectId, ref: 'HireBill', default: null }
  },
  { timestamps: true }
);

logSchema.index({ equipment: 1, date: 1 }, { unique: true });
logSchema.index({ status: 1, date: -1 });
logSchema.index({ project: 1, date: -1 });
logSchema.index({ equipment: 1, status: 1, hireBill: 1, date: 1 });
logSchema.index({ deployment: 1, date: 1 });
logSchema.index({ createdBy: 1, date: -1 });

export default mongoose.model<IEquipmentLog>('EquipmentLog', logSchema);
