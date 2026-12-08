import mongoose, { Document, Schema } from 'mongoose';

export const DEVICE_PLATFORMS = ['android', 'ios', 'web'] as const;
export type DevicePlatform = (typeof DEVICE_PLATFORMS)[number];

// An FCM registration token. A token belongs to one app install, so registering it again moves it
// to whoever is signed in on that device now.
export interface IDeviceToken extends Document {
  user: mongoose.Types.ObjectId;
  token: string;
  platform: DevicePlatform;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const deviceTokenSchema = new Schema<IDeviceToken>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    token: { type: String, required: true, unique: true },
    platform: { type: String, enum: DEVICE_PLATFORMS, required: true },
    lastSeenAt: { type: Date, required: true }
  },
  { timestamps: true }
);

deviceTokenSchema.index({ user: 1, lastSeenAt: -1 });

export default mongoose.model<IDeviceToken>('DeviceToken', deviceTokenSchema);
