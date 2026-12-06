import mongoose, { Document, Schema } from 'mongoose';

export type BackupRunType = 'manual' | 'scheduled' | 'pre-restore' | 'restore';

export interface IBackupLog extends Document {
  backupId: string;
  type: BackupRunType;
  backupType: 'database' | 'files' | 'full' | 'incremental';
  status: 'pending' | 'in-progress' | 'success' | 'failed';
  size: number;
  duration: number;
  startTime: Date;
  endTime: Date;
  isEncrypted: boolean;
  isHealthy: boolean;
  // Empty for scheduled runs, which have no acting user
  createdBy?: {
    id?: mongoose.Types.ObjectId;
    name?: string;
    email?: string;
  };
  modules: string[];
  errorMessage?: string;
  filePath?: string;
  // Backup file name inside BACKUP_DIR (never a path)
  fileName?: string;
  // sha256 of the gzip file, hex
  checksum?: string;
  collections: { name: string; count: number }[];
  metadata?: any;
}

const BackupLogSchema = new Schema<IBackupLog>({
  backupId: { type: String, required: true, unique: true },
  type: { type: String, enum: ['manual', 'scheduled', 'pre-restore', 'restore'], required: true },
  backupType: { type: String, enum: ['database', 'files', 'full', 'incremental'], required: true },
  status: { type: String, enum: ['pending', 'in-progress', 'success', 'failed'], default: 'pending' },
  size: { type: Number, default: 0 },
  duration: { type: Number, default: 0 },
  startTime: { type: Date, required: true },
  endTime: { type: Date },
  isEncrypted: { type: Boolean, default: false },
  isHealthy: { type: Boolean, default: true },
  createdBy: {
    id: { type: Schema.Types.ObjectId, ref: 'User' },
    name: { type: String },
    email: { type: String }
  },
  modules: [{ type: String }],
  errorMessage: { type: String },
  filePath: { type: String },
  fileName: { type: String },
  checksum: { type: String },
  collections: [{ _id: false, name: { type: String }, count: { type: Number } }],
  metadata: { type: Schema.Types.Mixed }
}, {
  timestamps: true
});

BackupLogSchema.index({ backupId: 1 });
BackupLogSchema.index({ status: 1 });
BackupLogSchema.index({ createdAt: -1 });
BackupLogSchema.index({ type: 1, status: 1, startTime: -1 });
BackupLogSchema.index({ fileName: 1 });

export default mongoose.model<IBackupLog>('BackupLog', BackupLogSchema);
