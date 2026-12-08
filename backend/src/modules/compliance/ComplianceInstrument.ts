import mongoose, { Document, Schema } from 'mongoose';

// Bank guarantees, insurance policies and statutory registrations a contractor must keep valid.
export const GUARANTEE_TYPES = ['bid-security', 'performance-bg', 'advance-bg', 'retention-bg'] as const;
export const INSURANCE_TYPES = ['insurance-car', 'insurance-wc', 'insurance-vehicle', 'insurance-other'] as const;
export const LICENCE_TYPES = [
  'licence-contractor-registration',
  'licence-labour',
  'licence-gst',
  'licence-pf-esi',
  'licence-other'
] as const;
export const INSTRUMENT_TYPES = [...GUARANTEE_TYPES, ...INSURANCE_TYPES, ...LICENCE_TYPES] as const;
export type InstrumentType = (typeof INSTRUMENT_TYPES)[number];

export const INSTRUMENT_KINDS = ['guarantee', 'insurance', 'licence'] as const;
export type InstrumentKind = (typeof INSTRUMENT_KINDS)[number];

export const TYPES_BY_KIND: Record<InstrumentKind, readonly InstrumentType[]> = {
  guarantee: GUARANTEE_TYPES,
  insurance: INSURANCE_TYPES,
  licence: LICENCE_TYPES
};

export const kindOf = (type: InstrumentType): InstrumentKind =>
  (INSTRUMENT_KINDS.find(kind => TYPES_BY_KIND[kind].includes(type)) as InstrumentKind);

export const INSTRUMENT_STATUSES = ['active', 'extended', 'released', 'invoked', 'expired'] as const;
export type InstrumentStatus = (typeof INSTRUMENT_STATUSES)[number];

/** Statuses under which the instrument is still held (and the bank still exposed). */
export const OPEN_STATUSES: InstrumentStatus[] = ['active', 'extended', 'expired'];

export interface IComplianceAttachment {
  _id: mongoose.Types.ObjectId;
  fileName: string;
  storedName: string;
  mimeType: string;
  size: number;
  label?: string;
  uploadedBy: mongoose.Types.ObjectId;
  uploadedAt: Date;
}

export interface IComplianceExtension {
  _id: mongoose.Types.ObjectId;
  previousValidTill?: Date;
  newValidTill: Date;
  newClaimPeriodEnd?: Date;
  note?: string;
  /** Attachment (in attachments[]) holding the bank's amendment letter or renewed policy. */
  document?: mongoose.Types.ObjectId;
  recordedBy: mongoose.Types.ObjectId;
  recordedAt: Date;
}

export interface IComplianceInstrument extends Document {
  type: InstrumentType;
  number: string;
  issuer: string;
  beneficiary?: string;
  description?: string;
  amount?: number;
  currency: 'INR';
  issueDate?: Date;
  validTill?: Date;
  claimPeriodEnd?: Date;
  project?: mongoose.Types.ObjectId;
  tender?: mongoose.Types.ObjectId;
  contact?: mongoose.Types.ObjectId;
  status: InstrumentStatus;
  statusDate?: Date;
  statusNote?: string;
  extensions: IComplianceExtension[];
  attachments: IComplianceAttachment[];
  createdBy: mongoose.Types.ObjectId;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<IComplianceAttachment>({
  fileName: { type: String, required: true, maxlength: 200 },
  storedName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true, min: 0 },
  label: { type: String, trim: true, maxlength: 120 },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  uploadedAt: { type: Date, required: true }
});

const extensionSchema = new Schema<IComplianceExtension>({
  previousValidTill: Date,
  newValidTill: { type: Date, required: true },
  newClaimPeriodEnd: Date,
  note: { type: String, trim: true, maxlength: 1000 },
  document: { type: Schema.Types.ObjectId },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  recordedAt: { type: Date, required: true }
});

const complianceInstrumentSchema = new Schema<IComplianceInstrument>(
  {
    type: { type: String, enum: INSTRUMENT_TYPES, required: true },
    number: { type: String, required: true, trim: true, maxlength: 100 },
    issuer: { type: String, required: true, trim: true, maxlength: 150 },
    beneficiary: { type: String, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 1000 },
    amount: { type: Number, min: 0 },
    currency: { type: String, enum: ['INR'], default: 'INR' },
    issueDate: Date,
    validTill: Date,
    claimPeriodEnd: Date,
    project: { type: Schema.Types.ObjectId, ref: 'Project' },
    tender: { type: Schema.Types.ObjectId, ref: 'Tender' },
    contact: { type: Schema.Types.ObjectId, ref: 'Contact' },
    status: { type: String, enum: INSTRUMENT_STATUSES, default: 'active' },
    statusDate: Date,
    statusNote: { type: String, trim: true, maxlength: 1000 },
    extensions: { type: [extensionSchema], default: [] },
    attachments: { type: [attachmentSchema], default: [] },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

complianceInstrumentSchema.index({ status: 1, validTill: 1 });
complianceInstrumentSchema.index({ type: 1, validTill: 1 });
complianceInstrumentSchema.index({ project: 1 });
// Finds the register record that stands in for a tender's own EMD / performance guarantee.
complianceInstrumentSchema.index({ tender: 1, type: 1 });
complianceInstrumentSchema.index({ issuer: 1 });

export default mongoose.model<IComplianceInstrument>('ComplianceInstrument', complianceInstrumentSchema);
