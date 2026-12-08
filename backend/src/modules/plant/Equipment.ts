import mongoose, { Schema, Document, Types } from 'mongoose';

export const EQUIPMENT_CATEGORIES = [
  'excavator', 'loader', 'crane', 'roller', 'concrete-mixer', 'batching-plant',
  'transit-mixer', 'tipper', 'dg-set', 'compressor', 'other'
] as const;
export const EQUIPMENT_STATUSES = ['available', 'deployed', 'under-maintenance', 'breakdown', 'disposed'] as const;
export const DOCUMENT_TYPES = ['insurance', 'fitness', 'puc', 'permit'] as const;
export const RATE_BASES = ['hour', 'day', 'month'] as const;
// Hour meter (SMR) for machines, odometer for vehicles such as tippers and transit mixers.
export const METER_TYPES = ['hours', 'km'] as const;

export type EquipmentStatus = typeof EQUIPMENT_STATUSES[number];
export type RateBasis = typeof RATE_BASES[number];
export type DocumentType = typeof DOCUMENT_TYPES[number];

export interface IEquipmentDocument {
  type: DocumentType;
  number?: string;
  issuedOn?: string;
  // YYYY-MM-DD
  expiresOn: string;
  notes?: string;
}

export interface IHireTerms {
  vendor?: Types.ObjectId;
  // Place of supply for GST: compared with the company's state on hire bills.
  vendorState?: string;
  vendorGstin?: string;
  rateBasis?: RateBasis;
  rate?: number;
  // Minimum billable units (hours or days, per the rate basis) per calendar month on hire.
  minimumBilling?: number;
  gstRate?: number;
}

export interface IEquipment extends Document {
  code: string;
  name: string;
  category: typeof EQUIPMENT_CATEGORIES[number];
  make?: string;
  machineModel?: string;
  registrationNumber?: string;
  serialNumber?: string;
  year?: number;
  meterType: typeof METER_TYPES[number];
  ownership: 'owned' | 'hired';
  hire?: IHireTerms;
  purchaseValue?: number;
  purchaseDate?: string;
  status: EquipmentStatus;
  currentDeployment?: Types.ObjectId | null;
  documents: IEquipmentDocument[];
  notes?: string;
  createdBy: Types.ObjectId;
  updatedBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const documentSchema = new Schema<IEquipmentDocument>(
  {
    type: { type: String, enum: DOCUMENT_TYPES, required: true },
    number: { type: String, trim: true },
    issuedOn: { type: String },
    expiresOn: { type: String, required: true },
    notes: { type: String, trim: true }
  },
  { _id: false }
);

const hireSchema = new Schema<IHireTerms>(
  {
    vendor: { type: Schema.Types.ObjectId, ref: 'Contact' },
    vendorState: { type: String, trim: true },
    vendorGstin: { type: String, trim: true, uppercase: true },
    rateBasis: { type: String, enum: RATE_BASES },
    rate: { type: Number, min: 0 },
    minimumBilling: { type: Number, min: 0, default: 0 },
    gstRate: { type: Number, min: 0, max: 28, default: 18 }
  },
  { _id: false }
);

const equipmentSchema = new Schema<IEquipment>(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: EQUIPMENT_CATEGORIES, required: true },
    make: { type: String, trim: true },
    machineModel: { type: String, trim: true },
    registrationNumber: { type: String, trim: true, uppercase: true },
    serialNumber: { type: String, trim: true },
    year: { type: Number, min: 1950 },
    meterType: { type: String, enum: METER_TYPES, default: 'hours' },
    ownership: { type: String, enum: ['owned', 'hired'], required: true },
    hire: { type: hireSchema },
    purchaseValue: { type: Number, min: 0 },
    purchaseDate: { type: String },
    status: { type: String, enum: EQUIPMENT_STATUSES, default: 'available' },
    currentDeployment: { type: Schema.Types.ObjectId, ref: 'EquipmentDeployment', default: null },
    documents: { type: [documentSchema], default: [] },
    notes: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

equipmentSchema.index({ status: 1, category: 1, name: 1 });
equipmentSchema.index({ category: 1, name: 1 });
equipmentSchema.index({ ownership: 1, 'hire.vendor': 1 });
equipmentSchema.index({ 'hire.vendor': 1 });
equipmentSchema.index({ registrationNumber: 1 }, { sparse: true });
equipmentSchema.index({ 'documents.expiresOn': 1 });

export default mongoose.model<IEquipment>('Equipment', equipmentSchema);
