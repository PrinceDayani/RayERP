import mongoose, { Document, Schema } from 'mongoose';

export const MOVEMENT_TYPES = ['OPENING', 'RECEIPT', 'ISSUE', 'TRANSFER_OUT', 'TRANSFER_IN', 'ADJUSTMENT', 'RETURN'] as const;
export type MovementType = typeof MOVEMENT_TYPES[number];

export const SOURCE_TYPES = ['GRN', 'ISSUE', 'RETURN', 'TRANSFER', 'ADJUSTMENT', 'OPENING'] as const;
export type SourceType = typeof SOURCE_TYPES[number];

/**
 * One line of the stock ledger. Append-only: corrections are new movements (a reversal carries
 * reversalOf). quantity and value are signed: positive into the store, negative out of it.
 * seq is the store-item balance version after this movement, i.e. its posting order.
 */
export interface IStockMovement extends Document {
  store: mongoose.Types.ObjectId;
  item: mongoose.Types.ObjectId;
  type: MovementType;
  date: Date;
  quantity: number;
  rate: number;
  value: number;
  balanceQty: number;
  balanceValue: number;
  seq: number;
  project?: mongoose.Types.ObjectId;
  boqItem?: mongoose.Types.ObjectId;
  activity?: string;
  sourceType: SourceType;
  sourceId: mongoose.Types.ObjectId;
  sourceNumber: string;
  reversalOf?: mongoose.Types.ObjectId;
  remarks?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
}

const stockMovementSchema = new Schema<IStockMovement>({
  store: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  type: { type: String, enum: MOVEMENT_TYPES, required: true },
  date: { type: Date, required: true },
  quantity: { type: Number, required: true },
  rate: { type: Number, required: true, min: 0 },
  value: { type: Number, required: true },
  balanceQty: { type: Number, required: true, min: 0 },
  balanceValue: { type: Number, required: true },
  seq: { type: Number, required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  boqItem: { type: Schema.Types.ObjectId },
  activity: { type: String, trim: true, maxlength: 200 },
  sourceType: { type: String, enum: SOURCE_TYPES, required: true },
  sourceId: { type: Schema.Types.ObjectId, required: true },
  sourceNumber: { type: String, required: true },
  reversalOf: { type: Schema.Types.ObjectId, ref: 'StockMovement' },
  remarks: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: { createdAt: true, updatedAt: false } });

stockMovementSchema.index({ store: 1, item: 1, seq: 1 }, { unique: true });
stockMovementSchema.index({ item: 1, date: -1 });
stockMovementSchema.index({ store: 1, date: -1 });
stockMovementSchema.index({ project: 1, type: 1, item: 1 });
stockMovementSchema.index({ sourceType: 1, sourceId: 1 });
stockMovementSchema.index({ type: 1, date: -1 });

const refuseChange = function (next: (error?: Error) => void) {
  next(new Error('Stock movements are append-only; post a reversing movement instead'));
};
stockMovementSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'replaceOne', 'findOneAndReplace'], refuseChange);
stockMovementSchema.pre(['deleteOne', 'deleteMany', 'findOneAndDelete'], refuseChange);
stockMovementSchema.pre('save', function (next) {
  if (!this.isNew) return next(new Error('Stock movements are append-only; post a reversing movement instead'));
  next();
});

export default mongoose.model<IStockMovement>('StockMovement', stockMovementSchema);
