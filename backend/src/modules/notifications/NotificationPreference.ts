import mongoose, { Document, Schema } from 'mongoose';
import { NOTIFICATION_CATEGORIES, NotificationCategory, OptionalChannel } from './notificationTypes';

// Only the switches a user changed are stored; anything missing falls back to defaultChannelSwitches.
export type StoredSwitches = Partial<Record<OptionalChannel, boolean>>;

export interface INotificationPreference extends Document {
  user: mongoose.Types.ObjectId;
  categories?: Partial<Record<NotificationCategory, StoredSwitches>>;
  createdAt: Date;
  updatedAt: Date;
}

const switchesSchema = new Schema(
  { email: Boolean, sms: Boolean, whatsapp: Boolean, push: Boolean },
  { _id: false }
);

const categoriesSchema = new Schema(
  Object.fromEntries(NOTIFICATION_CATEGORIES.map(category => [category, { type: switchesSchema, default: undefined }])),
  { _id: false }
);

const notificationPreferenceSchema = new Schema<INotificationPreference>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    categories: { type: categoriesSchema, default: undefined }
  },
  { timestamps: true }
);

export default mongoose.model<INotificationPreference>('NotificationPreference', notificationPreferenceSchema);
