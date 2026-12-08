import { ClientSession, Types } from 'mongoose';
import ChartOfAccount from '../models/ChartOfAccount';
import JournalEntry from '../models/JournalEntry';
import FiscalYear from '../models/FiscalYear';
import { generateJournalEntryNumber } from './journalNumberGenerator';

type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

/**
 * Accounts the operational modules post to. Each is found by code and created on first use, so
 * a fresh chart of accounts needs no manual setup before RA bills, purchases, subcontract bills,
 * plant hire or payroll can post.
 */
export const SYSTEM_ACCOUNTS = {
  CASH: { code: '1100', name: 'Cash', type: 'ASSET' },
  BANK: { code: '1150', name: 'Bank Accounts', type: 'ASSET' },
  RECEIVABLES: { code: '1200', name: 'Accounts Receivable', type: 'ASSET' },
  RETENTION_RECEIVABLE: { code: '1210', name: 'Retention Money Receivable', type: 'ASSET' },
  TDS_RECEIVABLE: { code: '1220', name: 'TDS Receivable', type: 'ASSET' },
  ADVANCES_TO_VENDORS: { code: '1240', name: 'Advances to Suppliers and Subcontractors', type: 'ASSET' },
  INPUT_CGST: { code: '1251', name: 'Input CGST', type: 'ASSET' },
  INPUT_SGST: { code: '1252', name: 'Input SGST', type: 'ASSET' },
  INPUT_IGST: { code: '1253', name: 'Input IGST', type: 'ASSET' },
  SECURITY_DEPOSITS: { code: '1260', name: 'Security Deposits and EMD', type: 'ASSET' },
  SALARY_ADVANCES: { code: '1270', name: 'Salary Advances and Loans', type: 'ASSET' },
  INVENTORY: { code: '1300', name: 'Inventory', type: 'ASSET' },
  PAYABLES: { code: '2100', name: 'Accounts Payable', type: 'LIABILITY' },
  RETENTION_PAYABLE: { code: '2110', name: 'Retention Money Payable', type: 'LIABILITY' },
  ADVANCES_FROM_CLIENTS: { code: '2120', name: 'Mobilisation Advances from Clients', type: 'LIABILITY' },
  OUTPUT_CGST: { code: '2310', name: 'Output CGST', type: 'LIABILITY' },
  OUTPUT_SGST: { code: '2311', name: 'Output SGST', type: 'LIABILITY' },
  OUTPUT_IGST: { code: '2312', name: 'Output IGST', type: 'LIABILITY' },
  TDS_PAYABLE: { code: '2320', name: 'TDS Payable', type: 'LIABILITY' },
  SALARIES_PAYABLE: { code: '2330', name: 'Salaries Payable', type: 'LIABILITY' },
  PF_PAYABLE: { code: '2331', name: 'Provident Fund Payable', type: 'LIABILITY' },
  ESI_PAYABLE: { code: '2332', name: 'ESI Payable', type: 'LIABILITY' },
  PT_PAYABLE: { code: '2333', name: 'Professional Tax Payable', type: 'LIABILITY' },
  CONTRACT_REVENUE: { code: '4200', name: 'Contract Revenue', type: 'REVENUE' },
  MATERIAL_CONSUMPTION: { code: '5100', name: 'Material Consumption', type: 'EXPENSE' },
  SUBCONTRACT_CHARGES: { code: '5200', name: 'Subcontract Charges', type: 'EXPENSE' },
  PLANT_HIRE: { code: '5300', name: 'Plant and Machinery Hire', type: 'EXPENSE' },
  FUEL: { code: '5310', name: 'Fuel and Lubricants', type: 'EXPENSE' },
  SALARIES: { code: '5400', name: 'Salaries and Wages', type: 'EXPENSE' },
  EMPLOYER_PF: { code: '5410', name: 'Employer PF Contribution', type: 'EXPENSE' },
  EMPLOYER_ESI: { code: '5420', name: 'Employer ESI Contribution', type: 'EXPENSE' },
  SITE_EXPENSES: { code: '5500', name: 'Site Expenses', type: 'EXPENSE' }
} as const satisfies Record<string, { code: string; name: string; type: AccountType }>;

export type SystemAccountKey = keyof typeof SYSTEM_ACCOUNTS;

export class GlPostingError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
    this.name = 'GlPostingError';
  }
}

const accountIdCache = new Map<SystemAccountKey, Types.ObjectId>();

export const getSystemAccountId = async (key: SystemAccountKey, session?: ClientSession): Promise<Types.ObjectId> => {
  const cached = accountIdCache.get(key);
  if (cached) return cached;
  const spec = SYSTEM_ACCOUNTS[key];
  // Read outside any transaction: an account that is already committed is safe to remember
  const existing = await ChartOfAccount.findOne({ code: spec.code }).select('_id').lean();
  if (existing) {
    accountIdCache.set(key, existing._id as Types.ObjectId);
    return existing._id as Types.ObjectId;
  }
  // Upsert keyed on the unique code, so two first uses at once still yield one account
  const account = await ChartOfAccount.findOneAndUpdate(
    { code: spec.code },
    { $setOnInsert: { code: spec.code, name: spec.name, type: spec.type, isGroup: false, isActive: true, allowPosting: true } },
    { upsert: true, new: true, session }
  ).select('_id');
  // Created inside a transaction, it exists only if that commits; a later lookup caches it then
  if (!session) accountIdCache.set(key, account!._id as Types.ObjectId);
  return account!._id as Types.ObjectId;
};

export interface PostingLine {
  account: SystemAccountKey | Types.ObjectId | string;
  debit?: number;
  credit?: number;
  project?: Types.ObjectId | string;
  description?: string;
}

export interface PostingInput {
  date: Date;
  description: string;
  reference: string;
  lines: PostingLine[];
  createdBy: Types.ObjectId | string;
  sourceType?: 'INVOICE' | 'VOUCHER' | 'PAYROLL' | 'ACCRUAL' | 'MANUAL';
  sourceId?: Types.ObjectId | string;
  session?: ClientSession;
}

const toPaise = (value: number | undefined) => Math.round((Number(value) || 0) * 100);

const isSystemKey = (value: unknown): value is SystemAccountKey =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(SYSTEM_ACCOUNTS, value);

/**
 * Posts a balanced journal entry and moves the account balances. Amounts are rounded to paise;
 * zero lines are dropped. Throws GlPostingError when the entry does not balance, an account is
 * missing or not postable, or the date falls in a closed fiscal year.
 */
export const postJournal = async (input: PostingInput) => {
  const { date, description, reference, createdBy, session } = input;

  const closed = await FiscalYear.findOne({ status: 'CLOSED', startDate: { $lte: date }, endDate: { $gte: date } })
    .select('_id')
    .session(session || null)
    .lean();
  if (closed) throw new GlPostingError('The accounting period for this date is closed', 409);

  const lines: { account: Types.ObjectId; debit: number; credit: number; project?: Types.ObjectId; description?: string }[] = [];
  let debitPaise = 0;
  let creditPaise = 0;
  for (const line of input.lines) {
    const debit = toPaise(line.debit);
    const credit = toPaise(line.credit);
    if (debit < 0 || credit < 0) throw new GlPostingError('Journal amounts cannot be negative');
    if (debit === 0 && credit === 0) continue;
    const account = isSystemKey(line.account)
      ? await getSystemAccountId(line.account, session)
      : new Types.ObjectId(String(line.account));
    lines.push({
      account,
      debit: debit / 100,
      credit: credit / 100,
      project: line.project ? new Types.ObjectId(String(line.project)) : undefined,
      description: line.description
    });
    debitPaise += debit;
    creditPaise += credit;
  }
  if (lines.length < 2) throw new GlPostingError('A journal entry needs at least two non-zero lines');
  if (debitPaise !== creditPaise) {
    throw new GlPostingError(`Journal entry does not balance: debit ${debitPaise / 100}, credit ${creditPaise / 100}`);
  }

  const accountIds = Array.from(new Set(lines.map(line => String(line.account))));
  const accounts = await ChartOfAccount.find({ _id: { $in: accountIds } }).select('type isGroup allowPosting isActive').session(session || null).lean();
  if (accounts.length !== accountIds.length) throw new GlPostingError('A journal line refers to an account that does not exist');
  const typeById = new Map(accounts.map(account => [String(account._id), account.type as AccountType]));
  for (const account of accounts) {
    if (account.isGroup || account.allowPosting === false || account.isActive === false) {
      throw new GlPostingError('A journal line posts to a group or inactive account');
    }
  }

  const sourceModule = input.sourceType === 'PAYROLL' ? 'PAY' : 'GL';
  const document = {
    entryType: 'MANUAL',
    status: 'POSTED',
    isPosted: true,
    approvalStatus: 'APPROVED',
    entryDate: date,
    postingDate: date,
    periodYear: date.getFullYear(),
    periodMonth: date.getMonth() + 1,
    description,
    reference,
    sourceType: input.sourceType,
    sourceId: input.sourceId ? new Types.ObjectId(String(input.sourceId)) : undefined,
    lines,
    totalDebit: debitPaise / 100,
    totalCredit: creditPaise / 100,
    createdBy,
    postedBy: createdBy
  };

  // Numbers come from a per-second sequence, so a concurrent posting can take the same one.
  // Retry outside transactions; inside one, the duplicate-key error aborts the transaction.
  let entry: any;
  for (let attempt = 0; !entry; attempt++) {
    const entryNumber = await generateJournalEntryNumber(input.sourceType || 'MANUAL', sourceModule);
    try {
      [entry] = await JournalEntry.create([{ ...document, entryNumber }], { session });
    } catch (error: any) {
      if (error?.code !== 11000 || session || attempt >= 4) throw error;
    }
  }

  // Debit-normal accounts grow with debits; credit-normal accounts with credits
  for (const line of lines) {
    const type = typeById.get(String(line.account));
    const delta = type === 'ASSET' || type === 'EXPENSE' ? line.debit - line.credit : line.credit - line.debit;
    await ChartOfAccount.updateOne({ _id: line.account }, { $inc: { balance: delta } }, { session });
  }

  return entry;
};

/** Posts the mirror image of an entry, for cancelling a posted document. */
export const reverseJournal = async (entryId: Types.ObjectId | string, createdBy: Types.ObjectId | string, reason: string, session?: ClientSession) => {
  const original = await JournalEntry.findById(entryId).session(session || null).lean();
  if (!original) throw new GlPostingError('Journal entry to reverse was not found', 404);
  return postJournal({
    date: new Date(),
    description: `Reversal of ${original.entryNumber}: ${reason}`,
    reference: original.reference || original.entryNumber,
    createdBy,
    sourceType: 'MANUAL',
    sourceId: original._id,
    session,
    lines: original.lines.map((line: any) => ({
      account: line.account,
      debit: line.credit,
      credit: line.debit,
      project: line.project,
      description: line.description
    }))
  });
};
