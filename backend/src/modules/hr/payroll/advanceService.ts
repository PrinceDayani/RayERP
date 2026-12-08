import { ClientSession, Types } from 'mongoose';
import Employee from '../employees/Employee';
import { postJournal, reverseJournal } from '../../../utils/glPosting';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { logger } from '../../../utils/logger';
import SalaryAdvance, { ISalaryAdvance } from './SalaryAdvance';
import Payslip, { LOCKED_PAYSLIP_STATUSES } from './Payslip';
import { inTransaction, journalDate, keyToDate, paise, PayrollError, periodIndex } from './payrollHelpers';

type Actor = { _id: Types.ObjectId | string };

export interface AdvanceInput {
  type: 'advance' | 'loan';
  amount: number;
  purpose?: string;
  // One of the two; the other is derived from the amount.
  instalmentAmount?: number;
  instalments?: number;
  recoveryStartYear: number;
  recoveryStartMonth: number;
}

/** Instalment amount and count from whichever of the two was given. */
const instalmentPlan = (input: AdvanceInput) => {
  if (input.instalmentAmount && input.instalmentAmount > 0) {
    if (input.instalmentAmount > input.amount) throw new PayrollError('The instalment cannot exceed the amount');
    const instalments = Math.ceil(paise(input.amount / input.instalmentAmount) - 0.0001);
    if (instalments > 120) throw new PayrollError('Recovery cannot run beyond 120 instalments');
    return { instalmentAmount: paise(input.instalmentAmount), instalments };
  }
  if (input.instalments && input.instalments > 0) {
    return { instalmentAmount: Math.ceil(input.amount / input.instalments), instalments: input.instalments };
  }
  throw new PayrollError('Give either the instalment amount or the number of instalments');
};

/** Months and amounts still to be recovered, from the month after the last recovery (or the start month). */
export const projectedSchedule = (a: Pick<ISalaryAdvance, 'amount' | 'recoveredAmount' | 'instalmentAmount' | 'recoveryStartYear' | 'recoveryStartMonth' | 'recoveries' | 'status'>) => {
  if (a.status === 'cancelled' || a.status === 'closed') return [];
  let index = periodIndex(a.recoveryStartYear, a.recoveryStartMonth);
  for (const r of a.recoveries || []) index = Math.max(index, periodIndex(r.year, r.month) + 1);
  let remaining = paise(a.amount - a.recoveredAmount);
  const schedule: { year: number; month: number; amount: number }[] = [];
  while (remaining > 0 && schedule.length < 120) {
    const amount = paise(Math.min(a.instalmentAmount, remaining));
    const year = Math.floor((index - 1) / 12);
    schedule.push({ year, month: index - year * 12, amount });
    remaining = paise(remaining - amount);
    index++;
  }
  return schedule;
};

export const createAdvance = async (employeeId: string, input: AdvanceInput, actor: Actor) => {
  const employee = await Employee.findById(employeeId).select('status').lean();
  if (!employee) throw new PayrollError('Employee not found', 404);
  if (employee.status !== 'active') throw new PayrollError('Advances can be given only to active employees');
  const plan = instalmentPlan(input);
  const advance = await SalaryAdvance.create({
    number: await generateDocumentNumber('ADV'),
    employee: employee._id,
    type: input.type,
    amount: input.amount,
    purpose: input.purpose,
    ...plan,
    recoveryStartYear: input.recoveryStartYear,
    recoveryStartMonth: input.recoveryStartMonth,
    status: 'pending',
    createdBy: actor._id,
  });
  logger.info('Salary advance created', { advanceId: String(advance._id), number: advance.number, userId: String(actor._id) });
  return advance;
};

const loadAdvance = async (id: string, session?: ClientSession) => {
  const advance = await SalaryAdvance.findById(id).session(session || null);
  if (!advance) throw new PayrollError('Advance not found', 404);
  return advance;
};

export const updateAdvance = async (id: string, input: AdvanceInput, actor: Actor) => {
  const advance = await loadAdvance(id);
  if (advance.status !== 'pending') throw new PayrollError(`A ${advance.status} advance cannot be edited`, 409);
  const plan = instalmentPlan(input);
  advance.set({
    type: input.type,
    amount: input.amount,
    purpose: input.purpose,
    ...plan,
    recoveryStartYear: input.recoveryStartYear,
    recoveryStartMonth: input.recoveryStartMonth,
  });
  await advance.save();
  logger.info('Salary advance updated', { advanceId: id, userId: String(actor._id) });
  return advance;
};

/** Pays the advance out: Dr Salary Advances, Cr Bank. Recovery in pay runs starts from here. */
export const disburseAdvance = async (id: string, input: { disbursementDate: string; bankReference: string }, actor: Actor, actorIsAdmin: boolean) => {
  const advance = await inTransaction(async session => {
    const current = await loadAdvance(id, session);
    if (current.status !== 'pending') throw new PayrollError(`A ${current.status} advance cannot be disbursed`, 409);
    if (!actorIsAdmin && String(current.createdBy) === String(actor._id)) {
      throw new PayrollError('You recorded this advance. Another approver must disburse it.', 403);
    }
    const entry = await postJournal({
      date: journalDate(input.disbursementDate),
      description: `Salary ${current.type} ${current.number} disbursed`,
      reference: input.bankReference,
      sourceType: 'PAYROLL',
      sourceId: current._id as Types.ObjectId,
      createdBy: actor._id,
      session,
      lines: [
        { account: 'SALARY_ADVANCES', debit: paise(current.amount), description: `Salary ${current.type} ${current.number}` },
        { account: 'BANK', credit: paise(current.amount), description: `Salary ${current.type} ${current.number}` },
      ],
    });
    current.status = 'active';
    current.disbursementDate = keyToDate(input.disbursementDate);
    current.bankReference = input.bankReference;
    current.disbursedBy = actor._id as Types.ObjectId;
    current.journalEntry = entry._id;
    await current.save({ session });
    return current;
  });
  logger.info('Salary advance disbursed', { advanceId: id, number: advance.number, userId: String(actor._id) });
  return advance;
};

/**
 * Cancels an advance that has not been recovered from. A disbursed one has its journal reversed.
 * An advance already in an approved, posted or paid pay run, or partly recovered, stays.
 */
export const cancelAdvance = async (id: string, reason: string, actor: Actor) => {
  const advance = await inTransaction(async session => {
    const current = await loadAdvance(id, session);
    if (!['pending', 'active'].includes(current.status)) throw new PayrollError(`A ${current.status} advance cannot be cancelled`, 409);
    if (current.recoveredAmount > 0) throw new PayrollError('Instalments have already been recovered: the advance cannot be cancelled', 409);
    const inRun = await Payslip.findOne({ 'advanceRecoveries.advance': current._id, status: { $in: LOCKED_PAYSLIP_STATUSES } })
      .select('runNumber').session(session).lean();
    if (inRun) throw new PayrollError(`Pay run ${inRun.runNumber} recovers from this advance. Reopen and recompute it first.`, 409);

    if (current.status === 'active' && current.journalEntry) {
      const reversal = await reverseJournal(current.journalEntry, actor._id, reason, session);
      current.reversalJournalEntry = reversal._id;
    }
    current.status = 'cancelled';
    current.cancelledBy = actor._id as Types.ObjectId;
    current.cancelledAt = new Date();
    current.cancelReason = reason;
    await current.save({ session });
    return current;
  });
  logger.info('Salary advance cancelled', { advanceId: id, number: advance.number, userId: String(actor._id) });
  return advance;
};
