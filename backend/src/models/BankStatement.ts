import mongoose, { Document, Schema } from 'mongoose';

// Shape of the bankstatements collection as written by the bank reconciliation controller.
export interface IBankStatement extends Document {
  accountId: mongoose.Types.ObjectId;
  statementDate: Date;
  openingBalance: number;
  closingBalance: number;
  transactions: {
    date: Date;
    description: string;
    reference: string;
    debit: number;
    credit: number;
    balance: number;
  }[];
  uploadedBy: mongoose.Types.ObjectId;
  status: 'pending' | 'reconciled' | 'partial';
  createdAt: Date;
  updatedAt: Date;
}

const BankStatementSchema = new Schema<IBankStatement>({
  accountId: { type: Schema.Types.ObjectId, ref: 'ChartOfAccount', required: true },
  statementDate: { type: Date, required: true },
  openingBalance: { type: Number, required: true },
  closingBalance: { type: Number, required: true },
  transactions: [{
    date: Date,
    description: String,
    reference: String,
    debit: { type: Number, default: 0 },
    credit: { type: Number, default: 0 },
    balance: Number
  }],
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  status: { type: String, enum: ['pending', 'reconciled', 'partial'], default: 'pending' }
}, { timestamps: true });

BankStatementSchema.index({ accountId: 1, statementDate: -1 });

export default mongoose.model<IBankStatement>('BankStatement', BankStatementSchema);
