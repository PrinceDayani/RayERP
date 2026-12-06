import mongoose from 'mongoose';
import JournalEntry from '../models/JournalEntry';
import InvoiceSequence from '../models/InvoiceSequence';

/**
 * Journal Entry Number Format: TYPE-SOURCE-YYYYMMDD-HHMMSS-XXX
 * - TYPE: Entry type (MAN=Manual, REC=Recurring, REV=Reversing, INV=Invoice, VOU=Voucher, etc.)
 * - SOURCE: Source module (GL=General Ledger, AP=Accounts Payable, AR=Accounts Receivable, etc.)
 * - YYYYMMDD: Date (20240115)
 * - HHMMSS: Time (143025)
 * - XXX: Sequential number (001-999)
 * 
 * Examples:
 * - MAN-GL-20240115-143025-001
 * - INV-AR-20240115-143026-001
 * - VOU-AP-20240115-143027-001
 */

type EntryType = 'MANUAL' | 'RECURRING' | 'REVERSING' | 'INVOICE' | 'VOUCHER' | 'PAYROLL' | 'DEPRECIATION' | 'ACCRUAL';
type SourceModule = 'GL' | 'AR' | 'AP' | 'INV' | 'PAY' | 'FA' | 'TAX';

const TYPE_MAP: Record<EntryType, string> = {
  MANUAL: 'MAN',
  RECURRING: 'REC',
  REVERSING: 'REV',
  INVOICE: 'INV',
  VOUCHER: 'VOU',
  PAYROLL: 'PAY',
  DEPRECIATION: 'DEP',
  ACCRUAL: 'ACC'
};

export const generateJournalEntryNumber = async (
  type: EntryType = 'MANUAL',
  source: SourceModule = 'GL'
): Promise<string> => {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10).replace(/-/g, '');
  const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, '');
  const typeCode = TYPE_MAP[type] || 'MAN';
  const prefix = `${typeCode}-${source}-${dateStr}-${timeStr}`;

  const lastEntry = await JournalEntry.findOne({
    entryNumber: { $regex: `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}` }
  })
    .sort({ entryNumber: -1 })
    .select('entryNumber')
    .lean();

  let sequence = 1;
  if (lastEntry?.entryNumber) {
    const parts = lastEntry.entryNumber.split('-');
    sequence = parseInt(parts[parts.length - 1]) + 1;
  }

  return `${prefix}-${String(sequence).padStart(3, '0')}`;
};

type InvoiceType = 'SALES' | 'PURCHASE';

// PREFIX-YYYYMM-NNNNN from an atomic per-prefix, per-month counter in InvoiceSequence.
const nextSequenceNumber = async (prefix: string, session?: mongoose.ClientSession): Promise<string> => {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;

  const sequence = await InvoiceSequence.findOneAndUpdate(
    { prefix, year, month },
    { $inc: { currentNumber: 1 }, lastGeneratedAt: now },
    { upsert: true, new: true, session }
  );

  return `${prefix}-${year}${String(month).padStart(2, '0')}-${String(sequence.currentNumber).padStart(5, '0')}`;
};

/**
 * Invoice Number Format: PREFIX-YYYYMM-NNNNN
 * - PREFIX: INV (Sales) or PINV (Purchase); the INV counter is shared with milestone billing invoices
 */
export const generateInvoiceNumber = async (
  type: InvoiceType = 'SALES',
  session?: mongoose.ClientSession
): Promise<string> => nextSequenceNumber(type === 'SALES' ? 'INV' : 'PINV', session);

/**
 * Document Number Format: PREFIX-YYYYMM-NNNNN from the same atomic per-prefix, per-month counter.
 * For operational documents (PO, GRN, RA bills, work orders, NCRs and so on); use a prefix of
 * 2-5 capital letters that no other document type uses.
 */
export const generateDocumentNumber = (prefix: string, session?: mongoose.ClientSession): Promise<string> =>
  nextSequenceNumber(prefix, session);

/** Payment Number Format: PAY-YYYYMM-NNNNN */
export const generatePaymentNumber = async (session?: mongoose.ClientSession): Promise<string> =>
  nextSequenceNumber('PAY', session);
