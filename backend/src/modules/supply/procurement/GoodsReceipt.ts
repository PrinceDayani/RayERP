import mongoose, { Document, Schema } from 'mongoose';

export interface IGrnLine {
  poLine: mongoose.Types.ObjectId;
  item: mongoose.Types.ObjectId;
  receivedQty: number;
  acceptedQty: number;
  rejectedQty: number;
  rejectionReason?: string;
  rate: number;
  gstRate: number;
  taxableValue: number;
  cgst: number;
  sgst: number;
  igst: number;
  total: number;
}

/** Goods received against a purchase order. Posting it moves stock in and books the payable. */
export interface IGoodsReceipt extends Document {
  grnNumber: string;
  purchaseOrder: mongoose.Types.ObjectId;
  poNumber: string;
  vendor: mongoose.Types.ObjectId;
  store: mongoose.Types.ObjectId;
  project?: mongoose.Types.ObjectId;
  receiptDate: Date;
  vendorInvoiceNo?: string;
  vendorInvoiceDate?: Date;
  challanNo?: string;
  vehicleNo?: string;
  remarks?: string;
  taxType: 'INTRA' | 'INTER';
  lines: IGrnLine[];
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  grandTotal: number;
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

const grnLineSchema = new Schema<IGrnLine>({
  poLine: { type: Schema.Types.ObjectId, required: true },
  item: { type: Schema.Types.ObjectId, ref: 'InventoryItem', required: true },
  receivedQty: { type: Number, required: true, min: 0 },
  acceptedQty: { type: Number, required: true, min: 0 },
  rejectedQty: { type: Number, default: 0, min: 0 },
  rejectionReason: { type: String, trim: true, maxlength: 200 },
  rate: { type: Number, required: true, min: 0 },
  gstRate: { type: Number, required: true, min: 0, max: 40 },
  taxableValue: { type: Number, required: true, min: 0 },
  cgst: { type: Number, default: 0, min: 0 },
  sgst: { type: Number, default: 0, min: 0 },
  igst: { type: Number, default: 0, min: 0 },
  total: { type: Number, required: true, min: 0 }
}, { _id: true });

const goodsReceiptSchema = new Schema<IGoodsReceipt>({
  grnNumber: { type: String, required: true },
  purchaseOrder: { type: Schema.Types.ObjectId, ref: 'PurchaseOrder', required: true },
  poNumber: { type: String, required: true },
  vendor: { type: Schema.Types.ObjectId, ref: 'Contact', required: true },
  store: { type: Schema.Types.ObjectId, ref: 'InventoryStore', required: true },
  project: { type: Schema.Types.ObjectId, ref: 'Project' },
  receiptDate: { type: Date, required: true },
  vendorInvoiceNo: { type: String, trim: true, maxlength: 50 },
  vendorInvoiceDate: Date,
  challanNo: { type: String, trim: true, maxlength: 50 },
  vehicleNo: { type: String, trim: true, maxlength: 30 },
  remarks: { type: String, trim: true, maxlength: 500 },
  taxType: { type: String, enum: ['INTRA', 'INTER'], required: true },
  lines: { type: [grnLineSchema], required: true },
  subtotal: { type: Number, default: 0 },
  cgstTotal: { type: Number, default: 0 },
  sgstTotal: { type: Number, default: 0 },
  igstTotal: { type: Number, default: 0 },
  taxTotal: { type: Number, default: 0 },
  grandTotal: { type: Number, default: 0 },
  journalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  status: { type: String, enum: ['posted', 'cancelled'], default: 'posted' },
  reversalJournalEntry: { type: Schema.Types.ObjectId, ref: 'JournalEntry' },
  cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  cancelledAt: Date,
  cancelReason: { type: String, trim: true, maxlength: 300 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
}, { timestamps: true });

goodsReceiptSchema.index({ grnNumber: 1 }, { unique: true });
goodsReceiptSchema.index({ purchaseOrder: 1, createdAt: -1 });
goodsReceiptSchema.index({ store: 1, receiptDate: -1 });
goodsReceiptSchema.index({ vendor: 1, receiptDate: -1 });
goodsReceiptSchema.index({ project: 1, receiptDate: -1 });
goodsReceiptSchema.index({ status: 1, receiptDate: -1 });

export default mongoose.model<IGoodsReceipt>('GoodsReceipt', goodsReceiptSchema);
