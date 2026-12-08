import { ClientSession, Types } from 'mongoose';
import Employee, { IEmployee } from '../employees/Employee';
import Department from '../departments/Department';
import Location from '../../organization/locations/Location';
import { dayKey, resolveRulesForEmployee } from '../../organization/workSchedule/scheduleService';
import { postJournal, reverseJournal } from '../../../utils/glPosting';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { appTimezone, zonedTimeToUtc } from '../../../utils/timezoneHelper';
import { logger } from '../../../utils/logger';
import PayRun, { IPayRun, IPayRunScope, IPayRunTotals, ISkippedEmployee } from './PayRun';
import Payslip, { IPayslip } from './Payslip';
import PayrollSettings, { IPayrollSettings } from './PayrollSettings';
import SalaryStructure, { ISalaryStructure } from './SalaryStructure';
import SalaryAdvance from './SalaryAdvance';
import FinalSettlement from './FinalSettlement';
import { AdvanceDue, componentsGross, computeLine, DayCounts, EMPTY_INPUTS, LineContext, LineInputs, LineResult } from './payrollCalculator';
import { loadAttendance, loadLeaves, loadMonthWindow, summariseMonth } from './monthSummary';
import { applyAdvanceRecoveries, salaryAccrualLines, salaryPaymentLines, undoAdvanceRecoveries } from './payrollJournal';
import {
  inTransaction, journalDate, keyToDate, monthEndKey, monthStartKey, paise, PayrollError, periodIndex, periodLabel,
} from './payrollHelpers';

type Actor = { _id: Types.ObjectId | string };

const EMPLOYEE_FIELDS =
  'employeeId firstName lastName department departments position jobTitle workLocation hireDate dateOfRelieving dateOfBirth statutory bankDetails.bankName bankDetails.accountNumber compensation.tds address.state status';

export const fullName = (e: Pick<IEmployee, 'firstName' | 'lastName'>) => `${e.firstName || ''} ${e.lastName || ''}`.trim();

export const scopeKeyOf = (scope: IPayRunScope) => (scope.type === 'all' ? 'all' : `${scope.type}:${scope.value}`);

const scopeFilter = (scope: IPayRunScope) => {
  if (scope.type === 'department') return { $or: [{ department: scope.value }, { departments: scope.value }] };
  if (scope.type === 'location') return { workLocation: scope.value };
  return {};
};

/** The salary structure in force for a month, per employee. */
export const structuresInForce = async (employeeIds: Types.ObjectId[], year: number, month: number) => {
  const structures = await SalaryStructure.find({
    employee: { $in: employeeIds },
    effectiveFrom: { $lte: keyToDate(monthStartKey(year, month)) },
  }).sort({ employee: 1, effectiveFrom: -1 }).lean();
  const byEmployee = new Map<string, ISalaryStructure>();
  for (const s of structures) {
    const id = String(s.employee);
    if (!byEmployee.has(id)) byEmployee.set(id, s as ISalaryStructure);
  }
  return byEmployee;
};

/** Instalments due in a month from each employee's active advances, oldest advance first. */
export const advancesDue = async (employeeIds: Types.ObjectId[], year: number, month: number) => {
  const advances = await SalaryAdvance.find({ employee: { $in: employeeIds }, status: 'active' })
    .sort({ createdAt: 1 })
    .select('employee number amount recoveredAmount instalmentAmount recoveryStartYear recoveryStartMonth')
    .lean();
  const byEmployee = new Map<string, AdvanceDue[]>();
  for (const a of advances) {
    if (periodIndex(a.recoveryStartYear, a.recoveryStartMonth) > periodIndex(year, month)) continue;
    const scheduled = paise(Math.min(a.instalmentAmount, a.amount - a.recoveredAmount));
    if (scheduled <= 0) continue;
    const id = String(a.employee);
    if (!byEmployee.has(id)) byEmployee.set(id, []);
    byEmployee.get(id)!.push({ advance: a._id as Types.ObjectId, number: a.number, scheduled });
  }
  return byEmployee;
};

/** Work location name -> state, for Professional Tax. */
export const locationStates = async () => {
  const locations = await Location.find({}).select('name address.state').lean();
  return new Map(locations.map(l => [l.name, l.address?.state || '']));
};

export const ptStateFor = (employee: Pick<IEmployee, 'workLocation' | 'address'>, structure: Pick<ISalaryStructure, 'ptState'>, states: Map<string, string>) =>
  structure.ptState || (employee.workLocation && states.get(employee.workLocation)) || employee.address?.state || undefined;

/** Age in whole years on a calendar day. */
const ageOn = (dateOfBirth: Date, key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  const [by, bm, bd] = dayKey(dateOfBirth).split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
};

export const isEpsEligible = (employee: Pick<IEmployee, 'dateOfBirth'>, onKey: string, settings: IPayrollSettings) =>
  !employee.dateOfBirth || ageOn(employee.dateOfBirth, onKey) < settings.pf.epsAgeLimit;

export const componentsOf = (s: Pick<ISalaryStructure, 'basic' | 'da' | 'hra' | 'conveyance' | 'specialAllowance' | 'otherAllowances'>) => ({
  basic: s.basic || 0,
  da: s.da || 0,
  hra: s.hra || 0,
  conveyance: s.conveyance || 0,
  specialAllowance: s.specialAllowance || 0,
  otherAllowances: (s.otherAllowances || []).map(a => ({ name: a.name, amount: a.amount })),
});

const snapshotNotes = (p: Pick<IPayslip, 'employeeSnapshot' | 'pfApplicable' | 'esiApplicable'>) => {
  const notes: string[] = [];
  if (p.pfApplicable && !p.employeeSnapshot.uan) notes.push('No UAN: left out of the ECR file');
  if (p.esiApplicable && !p.employeeSnapshot.esiIpNumber) notes.push('No ESI IP number');
  if (!p.employeeSnapshot.accountLast4) notes.push('No bank account on the employee record');
  return notes;
};

const lineFields = (result: LineResult, days: DayCounts) => ({
  days: { ...days, lopDays: result.lopDays, payableDays: result.payableDays },
  earnings: result.earnings,
  grossEarnings: result.grossEarnings,
  statutory: result.statutory,
  deductions: result.deductions,
  advanceRecoveries: result.advanceRecoveries,
  totalDeductions: result.totalDeductions,
  netPay: result.netPay,
  employer: result.employer,
});

/** Payroll figures re-derived from what a payslip stores, after its manual inputs change. */
const recalculate = (p: IPayslip, settings: IPayrollSettings) => {
  const days: DayCounts = {
    calendarDays: p.days.calendarDays,
    employmentDays: p.days.employmentDays,
    weeklyOffs: p.days.weeklyOffs,
    holidays: p.days.holidays,
    workingDays: p.days.workingDays,
    presentDays: p.days.presentDays,
    halfDays: p.days.halfDays,
    paidLeaveDays: p.days.paidLeaveDays,
    unpaidLeaveDays: p.days.unpaidLeaveDays,
    computedLopDays: p.days.computedLopDays,
    offDaysWorked: p.days.offDaysWorked,
  };
  const ctx: LineContext = {
    month: p.month,
    components: componentsOf(p.monthly),
    pfApplicable: p.pfApplicable,
    esiApplicable: p.esiApplicable,
    days,
    inputs: {
      overtime: p.inputs.overtime || 0,
      arrears: p.inputs.arrears || 0,
      otherEarnings: p.inputs.otherEarnings || 0,
      otherDeductions: p.inputs.otherDeductions || 0,
      lopOverride: p.inputs.lopOverride ?? null,
      note: p.inputs.note,
    },
    ptState: p.context.ptState,
    monthlyTds: p.context.monthlyTds,
    epsEligible: p.context.epsEligible,
    advanceDue: (p.context.advanceDue || []).map(d => ({ advance: d.advance, number: d.number, scheduled: d.scheduled })),
  };
  const result = computeLine(ctx, settings);
  return { ...lineFields(result, days), notes: [...result.notes, ...snapshotNotes(p)] };
};

const toPaise = (v: number) => Math.round((Number(v) || 0) * 100);

export const sumTotals = (slips: Pick<IPayslip, 'grossEarnings' | 'deductions' | 'totalDeductions' | 'netPay' | 'employer'>[]): IPayRunTotals => {
  const t = { gross: 0, pf: 0, esi: 0, pt: 0, tds: 0, advance: 0, otherDeductions: 0, deductions: 0, net: 0, employerEpf: 0, employerEps: 0, employerEdli: 0, employerPfAdmin: 0, employerEsi: 0 };
  for (const s of slips) {
    t.gross += toPaise(s.grossEarnings);
    t.pf += toPaise(s.deductions.pf);
    t.esi += toPaise(s.deductions.esi);
    t.pt += toPaise(s.deductions.pt);
    t.tds += toPaise(s.deductions.tds);
    t.advance += toPaise(s.deductions.advance);
    t.otherDeductions += toPaise(s.deductions.other);
    t.deductions += toPaise(s.totalDeductions);
    t.net += toPaise(s.netPay);
    t.employerEpf += toPaise(s.employer.epf);
    t.employerEps += toPaise(s.employer.eps);
    t.employerEdli += toPaise(s.employer.edli);
    t.employerPfAdmin += toPaise(s.employer.pfAdmin);
    t.employerEsi += toPaise(s.employer.esi);
  }
  const totals = { employees: slips.length } as IPayRunTotals;
  for (const [k, v] of Object.entries(t)) (totals as any)[k] = v / 100;
  return totals;
};

/** Checks the scope names a real department or location. */
export const validateScope = async (scope: IPayRunScope) => {
  if (scope.type === 'all') return;
  if (!scope.value) throw new PayrollError(`Choose a ${scope.type}`);
  const exists = scope.type === 'department'
    ? await Department.exists({ name: scope.value })
    : await Location.exists({ name: scope.value });
  if (!exists) throw new PayrollError(`Unknown ${scope.type} "${scope.value}"`);
};

const currentPeriod = () => {
  const [y, m] = dayKey(new Date(), appTimezone()).split('-').map(Number);
  return periodIndex(y, m);
};

export const createRun = async (input: { year: number; month: number; scope: IPayRunScope; remarks?: string }, actor: Actor) => {
  if (periodIndex(input.year, input.month) > currentPeriod()) {
    throw new PayrollError('A pay run cannot be created for a future month');
  }
  await validateScope(input.scope);
  const scopeKey = scopeKeyOf(input.scope);
  if (await PayRun.exists({ year: input.year, month: input.month, scopeKey })) {
    throw new PayrollError(`A pay run for ${periodLabel(input.year, input.month)} already exists for this scope`, 409);
  }
  const run = await PayRun.create({
    number: await generateDocumentNumber('PRUN'),
    year: input.year,
    month: input.month,
    scope: input.scope.type === 'all' ? { type: 'all' } : input.scope,
    scopeKey,
    remarks: input.remarks,
    createdBy: actor._id,
  });
  logger.info('Pay run created', { runId: String(run._id), number: run.number, userId: String(actor._id) });
  return run;
};

const loadRun = async (runId: string, session?: ClientSession) => {
  const run = await PayRun.findById(runId).session(session || null);
  if (!run) throw new PayrollError('Pay run not found', 404);
  return run;
};

const requireStatus = (run: IPayRun, allowed: IPayRun['status'][], action: string) => {
  if (!allowed.includes(run.status)) throw new PayrollError(`A ${run.status} pay run cannot be ${action}`, 409);
};

/**
 * Builds every payslip of the run from attendance, leave, structures and advances. Manual inputs
 * already entered are kept. Employees paid in another run of the month, settled in full and
 * final, or without a structure are listed as skipped.
 */
export const computeRun = async (runId: string, actor: Actor) => {
  const run = await loadRun(runId);
  requireStatus(run, ['draft', 'computed'], 'recomputed');
  const started = Date.now();

  const settings = await PayrollSettings.getSettings();
  const window = await loadMonthWindow(run.year, run.month);
  // Active staff, plus anyone relieved during or after the month (their status may already have
  // changed) so the days they worked are still paid.
  const employed = { $or: [{ status: 'active' }, { dateOfRelieving: { $gte: zonedTimeToUtc(run.year, run.month, 1) } }] };
  const candidates = await Employee.find({ $and: [employed, scopeFilter(run.scope)] }).select(EMPLOYEE_FIELDS).lean();
  const ids = candidates.map(e => e._id as Types.ObjectId);

  const [existing, elsewhere, settled, structures, attendance, leaves, advances, states] = await Promise.all([
    Payslip.find({ run: run._id }).select('employee inputs').lean(),
    Payslip.find({ year: run.year, month: run.month, employee: { $in: ids }, run: { $ne: run._id } }).select('employee runNumber').lean(),
    FinalSettlement.find({ employee: { $in: ids }, status: { $ne: 'cancelled' }, lastWorkingDay: { $lte: keyToDate(window.endKey) } })
      .select('employee number lastWorkingDay inputs.pendingSalaryDays').lean(),
    structuresInForce(ids, run.year, run.month),
    loadAttendance(ids, window),
    loadLeaves(ids, window),
    advancesDue(ids, run.year, run.month),
    locationStates(),
  ]);

  const keptInputs = new Map(existing.map(p => [String(p.employee), p.inputs as LineInputs]));
  const paidElsewhere = new Map(elsewhere.map(p => [String(p.employee), p.runNumber]));
  // A settlement with a last working day before the month, or one that pays the month's salary
  // itself (pending salary days), takes the employee out of the run. Otherwise the run pays the
  // month up to the last working day.
  const settledIn = new Map(settled.map(s => [String(s.employee), s]));
  const settlementCovers = (s: (typeof settled)[number]) =>
    s.lastWorkingDay < keyToDate(window.startKey) || (s.inputs?.pendingSalaryDays || 0) > 0;
  const unpaidLeaveTypes = new Set<string>(settings.unpaidLeaveTypes || []);

  const skipped: ISkippedEmployee[] = [];
  const docs: Partial<IPayslip>[] = [];
  const CHUNK = 20;

  for (let i = 0; i < candidates.length; i += CHUNK) {
    const chunk = candidates.slice(i, i + CHUNK);
    const built = await Promise.all(chunk.map(async employee => {
      const id = String(employee._id);
      const name = fullName(employee);
      const skip = (reason: string) => ({ skip: { employee: employee._id as Types.ObjectId, name, reason } });

      if (paidElsewhere.has(id)) return skip(`Already in pay run ${paidElsewhere.get(id)}`);
      const settlement = settledIn.get(id);
      if (settlement && settlementCovers(settlement)) return skip(`Covered by full and final settlement ${settlement.number}`);
      const structure = structures.get(id);
      if (!structure) return skip(`No salary structure in force for ${periodLabel(run.year, run.month)}`);

      const relievingDate = settlement && (!employee.dateOfRelieving || settlement.lastWorkingDay < employee.dateOfRelieving)
        ? settlement.lastWorkingDay
        : employee.dateOfRelieving;
      const rules = await resolveRulesForEmployee(employee._id);
      const days = summariseMonth({
        rules,
        window,
        hireDate: employee.hireDate,
        relievingDate,
        attendance: attendance.get(id),
        leaves: leaves.get(id),
        unpaidLeaveTypes,
        unmarkedDays: settings.unmarkedDays,
      });
      if (!days) return null;

      const inputs = keptInputs.get(id) || EMPTY_INPUTS;
      const components = componentsOf(structure);
      const ptState = ptStateFor(employee, structure, states);
      const monthlyTds = paise(employee.compensation?.tds || 0);
      const epsEligible = isEpsEligible(employee, window.endKey, settings);
      const advanceDue = advances.get(id) || [];
      const result = computeLine({
        month: run.month,
        components,
        pfApplicable: structure.pfApplicable,
        esiApplicable: structure.esiApplicable,
        days,
        inputs,
        ptState,
        monthlyTds,
        epsEligible,
        advanceDue,
      }, settings);

      const accountNumber = employee.bankDetails?.accountNumber || '';
      const payslip: Partial<IPayslip> = {
        run: run._id as Types.ObjectId,
        runNumber: run.number,
        employee: employee._id as Types.ObjectId,
        year: run.year,
        month: run.month,
        status: 'computed',
        employeeSnapshot: {
          employeeId: employee.employeeId,
          name,
          department: employee.department,
          designation: employee.jobTitle || employee.position,
          location: employee.workLocation,
          dateOfJoining: employee.hireDate,
          uan: employee.statutory?.uanNumber || undefined,
          esiIpNumber: structure.esiIpNumber || undefined,
          bankName: employee.bankDetails?.bankName || undefined,
          accountLast4: accountNumber ? accountNumber.slice(-4) : undefined,
        },
        structure: structure._id as Types.ObjectId,
        monthly: components,
        monthlyGross: componentsGross(components),
        pfApplicable: structure.pfApplicable,
        esiApplicable: structure.esiApplicable,
        context: { ptState, monthlyTds, epsEligible, advanceDue },
        inputs: { ...EMPTY_INPUTS, ...inputs },
        ...lineFields(result, days),
      };
      payslip.notes = [...result.notes, ...snapshotNotes(payslip as IPayslip)];
      return { payslip };
    }));

    for (const b of built) {
      if (!b) continue;
      if ('skip' in b) skipped.push(b.skip);
      else docs.push(b.payslip);
    }
  }

  const totals = sumTotals(docs as IPayslip[]);
  const updated = await inTransaction(async session => {
    const current = await PayRun.findOneAndUpdate(
      { _id: run._id, status: { $in: ['draft', 'computed'] } },
      {
        $set: {
          status: 'computed',
          totals,
          skipped,
          preparedBy: actor._id,
          preparedAt: new Date(),
        },
      },
      { new: true, session }
    );
    if (!current) throw new PayrollError('The pay run changed while it was being computed. Try again.', 409);
    await Payslip.deleteMany({ run: run._id }, { session });
    if (docs.length) await Payslip.insertMany(docs, { session });
    return current;
  });

  logger.info('Pay run computed', {
    runId: String(run._id),
    number: run.number,
    payslips: docs.length,
    skipped: skipped.length,
    durationMs: Date.now() - started,
    userId: String(actor._id),
  });
  return updated;
};

export interface InputChange {
  payslip: string;
  inputs: LineInputs;
}

/** Saves manual inputs on payslips of a computed run and recalculates them and the run totals. */
export const updateInputs = async (runId: string, changes: InputChange[], actor: Actor) => {
  const settings = await PayrollSettings.getSettings();
  return inTransaction(async session => {
    const run = await loadRun(runId, session);
    requireStatus(run, ['computed'], 'edited');

    const slips = await Payslip.find({ run: run._id, _id: { $in: changes.map(c => c.payslip) } }).session(session);
    if (slips.length !== changes.length) throw new PayrollError('A payslip does not belong to this pay run', 404);
    const byId = new Map(slips.map(s => [String(s._id), s]));

    for (const change of changes) {
      const slip = byId.get(change.payslip)!;
      if (change.inputs.lopOverride !== null && change.inputs.lopOverride !== undefined && change.inputs.lopOverride > slip.days.employmentDays) {
        throw new PayrollError(`${slip.employeeSnapshot.name}: LOP days cannot exceed ${slip.days.employmentDays}`);
      }
      slip.inputs = { ...change.inputs };
      slip.set(recalculate(slip, settings));
      await slip.save({ session });
    }

    const all = await Payslip.find({ run: run._id }).select('grossEarnings deductions totalDeductions netPay employer').session(session).lean();
    run.totals = sumTotals(all as IPayslip[]);
    run.preparedBy = actor._id as Types.ObjectId;
    run.preparedAt = new Date();
    await run.save({ session });
    return run;
  });
};

export const approveRun = async (runId: string, actor: Actor, actorIsAdmin: boolean) => {
  const run = await inTransaction(async session => {
    const current = await loadRun(runId, session);
    requireStatus(current, ['computed'], 'approved');
    if (!actorIsAdmin && current.preparedBy && String(current.preparedBy) === String(actor._id)) {
      throw new PayrollError('You prepared this pay run. Another approver must approve it.', 403);
    }
    const count = await Payslip.countDocuments({ run: current._id }).session(session);
    if (!count) throw new PayrollError('The pay run has no payslips to approve');
    const negative = await Payslip.findOne({ run: current._id, netPay: { $lt: 0 } }).select('employeeSnapshot.name').session(session).lean();
    if (negative) throw new PayrollError(`${negative.employeeSnapshot.name}: deductions exceed earnings. Fix the inputs before approving.`);

    current.status = 'approved';
    current.approvedBy = actor._id as Types.ObjectId;
    current.approvedAt = new Date();
    await current.save({ session });
    await Payslip.updateMany({ run: current._id }, { $set: { status: 'approved' } }, { session });
    return current;
  });
  logger.info('Pay run approved', { runId, number: run.number, userId: String(actor._id) });
  return run;
};

/** Sends an approved run back for changes. */
export const reopenRun = async (runId: string, actor: Actor) => {
  const run = await inTransaction(async session => {
    const current = await loadRun(runId, session);
    requireStatus(current, ['approved'], 'reopened');
    current.status = 'computed';
    current.approvedBy = undefined;
    current.approvedAt = undefined;
    await current.save({ session });
    await Payslip.updateMany({ run: current._id }, { $set: { status: 'computed' } }, { session });
    return current;
  });
  logger.info('Pay run reopened', { runId, number: run.number, userId: String(actor._id) });
  return run;
};

/** Posts the salary accrual journal and recovers advance instalments, in one transaction. */
export const postRun = async (runId: string, actor: Actor) => {
  const run = await inTransaction(async session => {
    const current = await loadRun(runId, session);
    requireStatus(current, ['approved'], 'posted');
    const slips = await Payslip.find({ run: current._id })
      .select('grossEarnings deductions totalDeductions netPay employer advanceRecoveries')
      .session(session)
      .lean();
    const t = sumTotals(slips as IPayslip[]);

    const entry = await postJournal({
      date: journalDate(monthEndKey(current.year, current.month)),
      description: `Salaries for ${periodLabel(current.year, current.month)} (${current.number})`,
      reference: current.number,
      sourceType: 'PAYROLL',
      sourceId: current._id as Types.ObjectId,
      createdBy: actor._id,
      session,
      lines: salaryAccrualLines({
        gross: t.gross,
        employeePf: t.pf,
        employeeEsi: t.esi,
        pt: t.pt,
        tds: t.tds,
        advance: t.advance,
        recoveries: t.otherDeductions,
        net: t.net,
        employerPf: t.employerEpf + t.employerEps + t.employerEdli + t.employerPfAdmin,
        employerEsi: t.employerEsi,
      }),
    });

    await applyAdvanceRecoveries(
      slips.flatMap(s => s.advanceRecoveries || []),
      { source: 'payroll', run: current._id as Types.ObjectId, year: current.year, month: current.month },
      session
    );

    current.totals = t;
    current.status = 'posted';
    current.postedBy = actor._id as Types.ObjectId;
    current.postedAt = new Date();
    current.journalEntry = entry._id;
    await current.save({ session });
    await Payslip.updateMany({ run: current._id }, { $set: { status: 'posted' } }, { session });
    return current;
  });
  logger.info('Pay run posted', { runId, number: run.number, journalEntry: String(run.journalEntry), userId: String(actor._id) });
  return run;
};

/** Reverses a posted (unpaid) run's journal and advance recoveries; the run goes back to computed. */
export const reverseRun = async (runId: string, reason: string, actor: Actor) => {
  const run = await inTransaction(async session => {
    const current = await loadRun(runId, session);
    requireStatus(current, ['posted'], 'reversed');
    const reversal = await reverseJournal(current.journalEntry!, actor._id, reason, session);
    await undoAdvanceRecoveries({ run: current._id as Types.ObjectId }, session);

    current.reversals.push({ journalEntry: reversal._id, reason, by: actor._id as Types.ObjectId, at: new Date() });
    current.status = 'computed';
    current.journalEntry = undefined;
    current.postedBy = undefined;
    current.postedAt = undefined;
    current.approvedBy = undefined;
    current.approvedAt = undefined;
    await current.save({ session });
    await Payslip.updateMany({ run: current._id }, { $set: { status: 'computed' } }, { session });
    return current;
  });
  logger.info('Pay run reversed', { runId, number: run.number, userId: String(actor._id) });
  return run;
};

/** Records the salary payment: Dr Salaries Payable, Cr Bank for the run's net pay. */
export const payRun = async (runId: string, input: { paymentDate: string; bankReference: string }, actor: Actor) => {
  const run = await inTransaction(async session => {
    const current = await loadRun(runId, session);
    requireStatus(current, ['posted'], 'marked paid');
    if (current.totals.net > 0) {
      const entry = await postJournal({
        date: journalDate(input.paymentDate),
        description: `Salary payment for ${periodLabel(current.year, current.month)} (${current.number})`,
        reference: input.bankReference,
        sourceType: 'PAYROLL',
        sourceId: current._id as Types.ObjectId,
        createdBy: actor._id,
        session,
        lines: salaryPaymentLines(current.totals.net),
      });
      current.paymentJournalEntry = entry._id;
    }
    current.status = 'paid';
    current.paymentDate = keyToDate(input.paymentDate);
    current.bankReference = input.bankReference;
    current.paidBy = actor._id as Types.ObjectId;
    current.paidAt = new Date();
    await current.save({ session });
    await Payslip.updateMany({ run: current._id }, { $set: { status: 'paid' } }, { session });
    return current;
  });
  logger.info('Pay run paid', { runId, number: run.number, userId: String(actor._id) });
  return run;
};

export const deleteRun = async (runId: string, actor: Actor) => {
  await inTransaction(async session => {
    const current = await loadRun(runId, session);
    requireStatus(current, ['draft', 'computed'], 'deleted');
    await Payslip.deleteMany({ run: current._id }, { session });
    await PayRun.deleteOne({ _id: current._id }, { session });
  });
  logger.info('Pay run deleted', { runId, userId: String(actor._id) });
};
