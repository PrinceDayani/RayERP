import mongoose, { Document, Schema } from 'mongoose';

/** Running quantity and value of one item in one store, maintained by stockService alongside each movement. */
export interface IStockBalance extends Document {
  store: mongoose.Types.ObjectId;
  item: mongoose.Types.ObjectId;
  quantity: number;
  value: number;
  avgCost: number;
  version: number;
  lastMovementAt?: Date;
  updatedAt: Date;
}

const stockBalanceSchema = new Schema<IStockBalance>({
  store: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  quantity: { type: Number, default: 0, min: 0 },
  value: { type: Number, default: 0 },
  avgCost: { type: Number, default: 0, min: 0 },
  version: { type: Number, default: 0 },
  lastMovementAt: Date
}, { timestamps: { createdAt: false, updatedAt: true } });

stockBalanceSchema.index({ store: 1, item: 1 }, { unique: true });
stockBalanceSchema.index({ item: 1 });
stockBalanceSchema.index({ store: 1, quantity: 1 });

export default mongoose.model<IStockBalance>('StockBalance', stockBalanceSchema);
