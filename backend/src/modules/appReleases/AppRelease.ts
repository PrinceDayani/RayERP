import mongoose, { Document, Schema } from 'mongoose';

export const APP_NAMES = ['ray-site'] as const;
export type AppName = (typeof APP_NAMES)[number];

// One APK per CPU type, or a universal one that runs on every phone
export const ABIS = ['universal', 'arm64-v8a', 'armeabi-v7a', 'x86_64'] as const;
export type Abi = (typeof ABIS)[number];

export interface IAppReleaseFile {
  abi: Abi;
  fileName: string;
  size: number;
  sha256: string;
}

/** A published version of a mobile app; phones offer it as an update when its build is higher. */
export interface IAppRelease extends Document {
  app: AppName;
  version: string;
  build: number;
  notes?: string;
  files: IAppReleaseFile[];
  publishedAt: Date;
}

const fileSchema = new Schema<IAppReleaseFile>(
  {
    abi: { type: String, enum: ABIS, required: true },
    fileName: { type: String, required: true },
    size: { type: Number, required: true },
    sha256: { type: String, required: true }
  },
  { _id: false }
);

const appReleaseSchema = new Schema<IAppRelease>({
  app: { type: String, enum: APP_NAMES, required: true },
  version: { type: String, required: true, trim: true },
  build: { type: Number, required: true, min: 1 },
  notes: { type: String, trim: true, maxlength: 1000 },
  files: { type: [fileSchema], validate: (files: unknown[]) => files.length > 0 },
  publishedAt: { type: Date, default: Date.now }
});

appReleaseSchema.index({ app: 1, build: -1 }, { unique: true });

export default mongoose.model<IAppRelease>('AppRelease', appReleaseSchema);
