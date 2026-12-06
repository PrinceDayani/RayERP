import mongoose, { Document, Schema } from 'mongoose';

export const ANNOUNCEMENT_AUDIENCES = ['all', 'team'] as const;

/** Management notice to everyone or to one team leader's team. Separate from Broadcast (an open
 *  chat-style message any user can send) because only management may announce and a team audience
 *  follows the reporting line, not a department. */
export interface IAnnouncement extends Document {
  title: string;
  body: string;
  audience: typeof ANNOUNCEMENT_AUDIENCES[number];
  teamLeader?: mongoose.Types.ObjectId;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const announcementSchema = new Schema<IAnnouncement>({
  title: { type: String, required: true, trim: true, maxlength: 120 },
  body: { type: String, required: true, trim: true, maxlength: 2000 },
  audience: { type: String, enum: ANNOUNCEMENT_AUDIENCES, required: true },
  // User of the team leader whose team receives a `team` announcement.
  teamLeader: { type: Schema.Types.ObjectId, ref: 'User' },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

announcementSchema.index({ createdAt: -1 });
announcementSchema.index({ audience: 1, teamLeader: 1, createdAt: -1 });

export default mongoose.model<IAnnouncement>('Announcement', announcementSchema);
