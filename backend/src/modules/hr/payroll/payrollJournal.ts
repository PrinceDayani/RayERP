import { ClientSession, Types } from 'mongoose';
import { PostingLine } from '../../../utils/glPosting';
import SalaryAdvance from './SalaryAdvance';
import { PayrollError, paise } from './payrollHelpers';

export interface SalaryPostingTotals {
  // Every earning: salary components, overtime, arrears, encashment, gratuity, notice pay.
  gross: number;
  employeePf: number;
  employeeEsi: number;
  pt: number;
  tds: number;
  advance: number;
  // Deductions that are recoveries rather than liabilities (other deductions, notice recovery).
  recoveries: number;
  net: number;
  employerPf: number;
  employerEsi: number;
}

/**
 * The accrual entry for salaries:
 *   Dr Salaries (gross), Dr Employer PF, Dr Employer ESI
 *   Cr PF Payable (employee + employer), Cr ESI Payable (employee + employer), Cr PT Payable,
 *   Cr TDS Payable, Cr Salary Advances (recovered instalments), Cr Salaries (other recoveries),
 *   Cr Salaries Payable (net pay).
 * Zero lines are dropped by postJournal.
 */
export const salaryAccrualLines = (t: SalaryPostingTotals): PostingLine[] => [
  { account: 'SALARIES', debit: paise(t.gross), description: 'Salaries and wages' },
  { account: 'EMPLOYER_PF', debit: paise(t.employerPf), description: 'Employer PF, EPS, EDLI and admin charges' },
  { account: 'EMPLOYER_ESI', debit: paise(t.employerEsi), description: 'Employer ESI contribution' },
  { account: 'PF_PAYABLE', credit: paise(t.employeePf + t.employerPf), description: 'PF payable, employee and employer' },
  { account: 'ESI_PAYABLE', credit: paise(t.employeeEsi + t.employerEsi), description: 'ESI payable, employee and employer' },
  { account: 'PT_PAYABLE', credit: paise(t.pt), description: 'Professional Tax deducted' },
  { account: 'TDS_PAYABLE', credit: paise(t.tds), description: 'TDS on salaries' },
  { account: 'SALARY_ADVANCES', credit: paise(t.advance), description: 'Advance instalments recovered' },
  { account: 'SALARIES', credit: paise(t.recoveries), description: 'Other deductions recovered from salaries' },
  { account: 'SALARIES_PAYABLE', credit: paise(t.net), description: 'Net pay due' },
];

/** Dr Salaries Payable, Cr Bank: paying out net pay already accrued. */
export const salaryPaymentLines = (net: number): PostingLine[] => [
  { account: 'SALARIES_PAYABLE', debit: paise(net), description: 'Net pay paid' },
  { account: 'BANK', credit: paise(net), description: 'Salary payment' },
];

interface RecoverySource {
  source: 'payroll' | 'settlement';
  run?: Types.ObjectId;
  settlement?: Types.ObjectId;
  year: number;
  month: number;
}

/**
 * Records recovered instalments against their advances, closing any that are fully recovered.
 * Fails the transaction when an advance no longer has the amount outstanding (it was recovered
 * elsewhere since the figures were computed).
 */
export const applyAdvanceRecoveries = async (
  items: { advance: Types.ObjectId; number: string; amount: number }[],
  from: RecoverySource,
  session: ClientSession
) => {
  const byAdvance = new Map<string, { number: string; amount: number }>();
  for (const item of items) {
    if (!(item.amount > 0)) continue;
    const key = String(item.advance);
    const prev = byAdvance.get(key);
    byAdvance.set(key, { number: item.number, amount: paise((prev?.amount || 0) + item.amount) });
  }

  for (const [id, { number, amount }] of byAdvance) {
    const updated = await SalaryAdvance.findOneAndUpdate(
      {
        _id: id,
        status: 'active',
        $expr: { $gte: [{ $subtract: ['$amount', '$recoveredAmount'] }, amount - 0.005] },
      },
      {
        $inc: { recoveredAmount: amount },
        $push: { recoveries: { ...from, amount, at: new Date() } },
      },
      { new: true, session }
    );
    if (!updated) {
      throw new PayrollError(`Advance ${number} no longer has ${amount} outstanding. Recompute before posting.`, 409);
    }
    if (updated.amount - updated.recoveredAmount <= 0.005) {
      updated.status = 'closed';
      await updated.save({ session });
    }
  }
};

/** Takes back the recoveries a reversed run or settlement made, reopening closed advances. */
export const undoAdvanceRecoveries = async (match: { run?: Types.ObjectId; settlement?: Types.ObjectId }, session: ClientSession) => {
  const field = match.run ? 'run' : 'settlement';
  const id = String(match.run || match.settlement);
  const advances = await SalaryAdvance.find({ [`recoveries.${field}`]: match.run || match.settlement }).session(session);
  for (const advance of advances) {
    const mine = advance.recoveries.filter(r => String(r[field]) === id);
    const amount = paise(mine.reduce((total, r) => total + (r.amount || 0), 0));
    advance.recoveries = advance.recoveries.filter(r => String(r[field]) !== id) as any;
    advance.recoveredAmount = paise(Math.max(0, advance.recoveredAmount - amount));
    if (advance.status === 'closed') advance.status = 'active';
    await advance.save({ session });
  }
};
