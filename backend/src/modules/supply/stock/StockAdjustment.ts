import mongoose, { Document, Schema } from 'mongoose';

export const ADJUSTMENT_REASONS = ['physical_count', 'damage', 'theft_loss', 'expiry', 'wastage', 'found', 'other'] as const;

export interface IAdjustmentLine {
  item: mongoose.Types.ObjectId;
  direction: 'in' | 'out';
  quantity: number;
  rate: number;
  value: number;
}

/** Opening stock (kind OPENING) or a stock correction (kind ADJUSTMENT) for one store. */
export interface IStockAdjustment extends Document {
  adjustmentNumber: string;
  kind: 'OPENING' | 'ADJUSTMENT';
  store: mongoose.Types.ObjectId;
  date: Date;
  reason?: typeof ADJUSTMENT_REASONS[number];
  remarks?: string;
  lines: IAdjustmentLine[];
  totalIn: number;
  totalOut: number;
  journalEntry?: mongoose.Types.ObjectId;
  status: 'posted' | 'cancelled';
  reversalJournalEntry?: mongoose.Types.ObjectId;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<IAdjustmentLine>({
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  direction: { type: String, enum: ['in', 'out'], required: true },
  quantity: { type: Number, required: true, min: 0 },
  rate: { type: Number, required: true, min: 0 },
  value: { type: Number, required: true, min: 0 }
}, { _id: true });

const stockAdjustmentSchema = new Schema<IStockAdjustment>({
  adjustmentNumber: { type: String, required: true },
  kind: { type: String, enum: ['OPENING', 'ADJUSTMENT'], required: true },
  store: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  date: { type: Date, required: true },
  reason: { type: String, enum: ADJUSTMENT_REASONS },
  remarks: { type: String, trim: true, maxlength: 500 },
  lines: { type: [lineSchema], required: true },
  totalIn: { type: Number, default: 0 },
  totalOut: { type: Number, default: 0 },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  status: { type: String, enum: ['posted', 'cancelled'], default: 'posted' },
  reversalJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

stockAdjustmentSchema.index({ adjustmentNumber: 1 }, { unique: true });
stockAdjustmentSchema.index({ store: 1, date: -1 });
stockAdjustmentSchema.index({ kind: 1, status: 1, date: -1 });

export default mongoose.model<IStockAdjustment>('StockAdjustment', stockAdjustmentSchema);
