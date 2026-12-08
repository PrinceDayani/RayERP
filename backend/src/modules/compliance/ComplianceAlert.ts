import mongoose, { Document, Schema } from 'mongoose';

export const ALERT_THRESHOLDS = ['d60', 'd30', 'd15', 'd7', 'expired'] as const;
export type AlertThreshold = (typeof ALERT_THRESHOLDS)[number];

// One document per alert sent. The unique key makes each (instrument, threshold, validity date)
// fire once, across server instances and re-runs; an extension's new date starts afresh.
export interface IComplianceAlert extends Document {
  /** "register:<instrumentId>" or "tender:<tenderId>:emd" / "tender:<tenderId>:performanceGuarantee". */
  key: string;
  threshold: AlertThreshold;
  validTill: Date;
  recipients: number;
  sentAt: Date;
}

const complianceAlertSchema = new Schema<IComplianceAlert>({
  key: { type: String, required: true },
  threshold: { type: String, enum: ALERT_THRESHOLDS, required: true },
  validTill: { type: Date, required: true },
  recipients: { type: Number, default: 0 },
  sentAt: { type: Date, required: true }
});

complianceAlertSchema.index({ key: 1, threshold: 1, validTill: 1 }, { unique: true });

export default mongoose.model<IComplianceAlert>('ComplianceAlert', complianceAlertSchema);
