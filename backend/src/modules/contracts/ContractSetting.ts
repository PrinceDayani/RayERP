import mongoose, { Document, Schema } from 'mongoose';

/** Per-project contract terms that new client RA bills start from. */
export interface IContractSetting extends Document {
  project: mongoose.Types.ObjectId;
  retentionPercent: number;
  advanceRecoveryPercent: number;
  tdsPercent: number;
  labourCessPercent: number;
  securityDepositPercent: number;
  gstRate: number;
  clientGstin?: string;
  clientStateCode?: string;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

export const CONTRACT_DEFAULTS = {
  retentionPercent: 5,
  advanceRecoveryPercent: 0,
  tdsPercent: 2,
  labourCessPercent: 1,
  securityDepositPercent: 0,
  gstRate: 18
} as const;

const contractSettingSchema = new Schema<IContractSetting>({
  project: { type: Schema.Types.ObjectId, ref: 'Project', required: true },
  retentionPercent: { type: Number, default: CONTRACT_DEFAULTS.retentionPercent, min: 0, max: 100 },
  advanceRecoveryPercent: { type: Number, default: CONTRACT_DEFAULTS.advanceRecoveryPercent, min: 0, max: 100 },
  tdsPercent: { type: Number, default: CONTRACT_DEFAULTS.tdsPercent, min: 0, max: 100 },
  labourCessPercent: { type: Number, default: CONTRACT_DEFAULTS.labourCessPercent, min: 0, max: 100 },
  securityDepositPercent: { type: Number, default: CONTRACT_DEFAULTS.securityDepositPercent, min: 0, max: 100 },
  gstRate: { type: Number, default: CONTRACT_DEFAULTS.gstRate, min: 0, max: 100 },
  clientGstin: { type: String, trim: true, uppercase: true, maxlength: 15 },
  clientStateCode: { type: String, trim: true, maxlength: 2 },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

contractSettingSchema.index({ project: 1 }, { unique: true });

export default mongoose.model<IContractSetting>('ContractSetting', contractSettingSchema);
