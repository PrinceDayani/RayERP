import mongoose, { Document, Schema } from 'mongoose';

/** A store holding stock: a site store for a project, or a central warehouse with no project. */
export interface IInventoryStore extends Document {
  name: string;
  code: string;
  project?: mongoose.Types.ObjectId;
  location?: mongoose.Types.ObjectId;
  storekeeper?: mongoose.Types.ObjectId;
  address?: string;
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const inventoryStoreSchema = new Schema<IInventoryStore>({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 20 },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  location: { type: Schema.Types.ObjectId, ref: 'Location' },
  storekeeper: { type: Schema.Types.ObjectId, ref: 'User' },
  address: { type: String, trim: true, maxlength: 300 },
  active: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

inventoryStoreSchema.index({ code: 1 }, { unique: true });
inventoryStoreSchema.index({ project: 1, active: 1 });
inventoryStoreSchema.index({ storekeeper: 1 });
inventoryStoreSchema.index({ active: 1, name: 1 });

export default mongoose.model<IInventoryStore>('InventoryStore', inventoryStoreSchema);
