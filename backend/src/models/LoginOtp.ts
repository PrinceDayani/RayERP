import mongoose, { Document, Schema } from 'mongoose';

// Email login code (fallback when the SMS OTP does not arrive). One document per user;
// only a bcrypt hash of the code is stored, and MongoDB deletes the document at purgeAt.
export interface ILoginOtp extends Document {
  user: mongoose.Types.ObjectId;
  codeHash?: string;
  codeExpiresAt?: Date;
  attempts: number;
  sendCount: number;
  windowStartedAt: Date;
  lastSentAt: Date;
  purgeAt: Date;
}

const loginOtpSchema = new Schema<ILoginOtp>({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  codeHash: { type: String },
  codeExpiresAt: { type: Date },
  attempts: { type: Number, default: 0 },
  sendCount: { type: Number, default: 0 },
  windowStartedAt: { type: Date, required: true },
  lastSentAt: { type: Date, required: true },
  purgeAt: { type: Date, required: true },
});

loginOtpSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0 });

export default mongoose.model<ILoginOtp>('LoginOtp', loginOtpSchema);
