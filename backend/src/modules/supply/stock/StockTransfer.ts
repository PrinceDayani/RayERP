import mongoose, { Document, Schema } from 'mongoose';

export interface ITransferLine {
  item: mongoose.Types.ObjectId;
  quantity: number;
  rate: number;
  value: number;
}

/** Stock sent from one store to another: out of the source on dispatch, into the destination on receipt. */
export interface IStockTransfer extends Document {
  transferNumber: string;
  fromStore: mongoose.Types.ObjectId;
  toStore: mongoose.Types.ObjectId;
  dispatchDate: Date;
  receivedDate?: Date;
  vehicleNo?: string;
  remarks?: string;
  lines: ITransferLine[];
  totalValue: number;
  status: 'in_transit' | 'received' | 'cancelled';
  receivedBy?: mongoose.Types.ObjectId;
  cancelledBy?: mongoose.Types.ObjectId;
  cancelledAt?: Date;
  cancelReason?: string;
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const lineSchema = new Schema<ITransferLine>({
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  quantity: { type: Number, required: true, min: 0 },
  rate: { type: Number, required: true, min: 0 },
  value: { type: Number, required: true, min: 0 }
}, { _id: true });

const stockTransferSchema = new Schema<IStockTransfer>({
  transferNumber: { type: String, required: true },
  fromStore: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  toStore: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  dispatchDate: { type: Date, required: true },
  receivedDate: Date,
  vehicleNo: { type: String, trim: true, maxlength: 30 },
  remarks: { type: String, trim: true, maxlength: 500 },
  lines: { type: [lineSchema], required: true },
  totalValue: { type: Number, default: 0 },
  status: { type: String, enum: ['in_transit', 'received', 'cancelled'], default: 'in_transit' },
  receivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

stockTransferSchema.index({ transferNumber: 1 }, { unique: true });
stockTransferSchema.index({ status: 1, dispatchDate: -1 });
stockTransferSchema.index({ fromStore: 1, dispatchDate: -1 });
stockTransferSchema.index({ toStore: 1, status: 1 });

export default mongoose.model<IStockTransfer>('StockTransfer', stockTransferSchema);
