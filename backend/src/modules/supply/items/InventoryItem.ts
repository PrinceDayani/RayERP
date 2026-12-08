import mongoose, { Document, Schema } from 'mongoose';
import { GST_RATES } from '../shared/gst';

export const ITEM_UNITS = [
  'nos', 'kg', 'g', 'quintal', 'MT', 'm', 'rmt', 'mm', 'km', 'm²', 'sqft', 'm³', 'cft', 'brass',
  'bag', 'litre', 'kl', 'set', 'pair', 'box', 'roll', 'bundle', 'sheet', 'length', 'drum', 'can', 'packet', 'trip', 'lot'
] as const;

export type ItemUnit = typeof ITEM_UNITS[number];

/** A material or consumable kept in site stores. */
export interface IInventoryItem extends Document {
  code: string;
  name: string;
  unit: ItemUnit;
  category?: string;
  hsnCode?: string;
  gstRate: number;
  reorderLevel: number;
  description?: string;
  active: boolean;
  createdBy: mongoose.Types.ObjectId;
  updatedBy?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const inventoryItemSchema = new Schema<IInventoryItem>({
  code: { type: String, required: true, trim: true, uppercase: true, maxlength: 30 },
  name: { type: String, required: true, trim: true, maxlength: 150 },
  unit: { type: String, enum: ITEM_UNITS, required: true },
  category: { type: String, trim: true, maxlength: 60 },
  hsnCode: { type: String, trim: true, maxlength: 8 },
  gstRate: {
    type: Number,
    default: 18,
    validate: { validator: (rate: number) => (GST_RATES as readonly number[]).includes(rate), message: 'gstRate is not a GST slab' }
  },
  reorderLevel: { type: Number, default: 0, min: 0 },
  description: { type: String, trim: true, maxlength: 500 },
  active: { type: Boolean, default: true },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

inventoryItemSchema.index({ code: 1 }, { unique: true });
inventoryItemSchema.index({ active: 1, name: 1 });
inventoryItemSchema.index({ category: 1, name: 1 });

export default mongoose.model<IInventoryItem>('InventoryItem', inventoryItemSchema);
