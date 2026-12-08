import { ClientSession, Types } from 'mongoose';
import Employee from '../employees/Employee';
import { dayKey } from '../../organization/workSchedule/scheduleService';
import { postJournal, reverseJournal } from '../../../utils/glPosting';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { logger } from '../../../utils/logger';
import FinalSettlement, { IFinalSettlement, ISettlementInputs, ISettlementStatement } from './FinalSettlement';
import PayrollSettings, { IPayrollSettings } from './PayrollSettings';
import SalaryStructure from './SalaryStructure';
import SalaryAdvance from './SalaryAdvance';
import Payslip from './Payslip';
import { componentsGross, computeGratuity, computeLine, DayCounts, EMPTY_INPUTS, serviceLength } from './payrollCalculator';
import { applyAdvanceRecoveries, salaryAccrualLines, salaryPaymentLines, undoAdvanceRecoveries } from './payrollJournal';
import { componentsOf, fullName, isEpsEligible, locationStates, ptStateFor } from './payRunService';
import { daysInMonth, inTransaction, journalDate, keyToDate, monthStartKey, paise, PayrollError } from './payrollHelpers';

type Actor = { _id: Types.ObjectId | string };

const EMPLOYEE_FIELDS = 'employeeId firstName lastName department position jobTitle workLocation hireDate dateOfBirth compensation.tds address.state status';

const daysBetween = (fromKey: string, toKey: string) =>
  Math.round((keyToDate(toKey).getTime() - keyToDate(fromKey).getTime()) / 86_400_000) + 1;

const loadEmployee = async (employeeId: string) => {
  const employee = await Employee.findById(employeeId).select(EMPLOYEE_FIELDS).lean();
  if (!employee) throw new PayrollError('Employee not found', 404);
  return employee;
};

const structureOn = (employeeId: Types.ObjectId | string, lwdKey: string) =>
  SalaryStructure.findOne({ employee: employeeId, effectiveFrom: { $lte: keyToDate(lwdKey) } }).sort({ effectiveFrom: -1 }).lean();

const outstandingAdvances = async (employeeId: Types.ObjectId | string) => {
  const advances = await SalaryAdvance.find({ employee: employeeId, status: 'active' })
    .sort({ createdAt: 1 })
    .select('number amount recoveredAmount')
    .lean();
  return advances
    .map(a => ({ advance: a._id as Types.ObjectId, number: a.number, balance: paise(a.amount - a.recoveredAmount) }))
    .filter(a => a.balance > 0);
};

/** Figures to start a settlement from: service length, suggested pending days, open advances. */
export const settlementPrefill = async (employeeId: string, lwdKey: string) => {
  const employee = await loadEmployee(employeeId);
  const hireKey = dayKey(employee.hireDate);
  if (lwdKey < hireKey) throw new PayrollError('The last working day is before the joining date');

  const [y, m] = lwdKey.split('-').map(Number);
  const [structure, paidInMonth, advances, existing] = await Promise.all([
    structureOn(employee._id as Types.ObjectId, lwdKey),
    Payslip.findOne({ employee: employee._id, year: y, month: m }).select('runNumber status').lean(),
    outstandingAdvances(employee._id as Types.ObjectId),
    FinalSettlement.findOne({ employee: employee._id, status: { $ne: 'cancelled' } }).select('number status').lean(),
  ]);
  const monthStart = monthStartKey(y, m);
  const fromKey = hireKey > monthStart ? hireKey : monthStart;

  return {
    employee: {
      _id: employee._id,
      employeeId: employee.employeeId,
      name: fullName(employee),
      department: employee.department,
      designation: employee.jobTitle || employee.position,
      dateOfJoining: employee.hireDate,
      status: employee.status,
    },
    structure: structure ? { ...componentsOf(structure), _id: structure._id, effectiveFrom: structure.effectiveFrom, monthlyGross: componentsGross(componentsOf(structure)) } : null,
    service: serviceLength(hireKey, lwdKey),
    paidInMonth: paidInMonth ? { runNumber: paidInMonth.runNumber, status: paidInMonth.status } : null,
    suggested: {
      pendingSalaryDays: paidInMonth ? 0 : daysBetween(fromKey, lwdKey),
      tds: paise(employee.compensation?.tds || 0),
    },
    advances,
    existingSettlement: existing ? { _id: existing._id, number: existing.number, status: existing.status } : null,
  };
};

/** The settlement statement and its notes from the employee, structure and inputs. */
const buildStatement = async (employeeId: string, lwdKey: string, inputs: ISettlementInputs, settings: IPayrollSettings) => {
  const employee = await loadEmployee(employeeId);
  const hireKey = dayKey(employee.hireDate);
  if (lwdKey < hireKey) throw new PayrollError('The last working day is before the joining date');
  const structure = await structureOn(employee._id as Types.ObjectId, lwdKey);
  if (!structure) throw new PayrollError('The employee has no salary structure in force on the last working day');

  const [y, m] = lwdKey.split('-').map(Number);
  const calendarDays = daysInMonth(y, m);
  if (inputs.pendingSalaryDays > calendarDays) {
    throw new PayrollError(`Pending salary days cannot exceed ${calendarDays}`);
  }

  const components = componentsOf(structure);
  const monthlyGross = componentsGross(components);
  const states = await locationStates();
  const rules = settings.settlement;
  const notes: string[] = [];

  // Salary for the unpaid days of the final month, with PF, ESI and PT as in a pay run.
  const days: DayCounts = {
    calendarDays,
    employmentDays: inputs.pendingSalaryDays,
    weeklyOffs: 0,
    holidays: 0,
    workingDays: 0,
    presentDays: 0,
    halfDays: 0,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
    computedLopDays: 0,
    offDaysWorked: 0,
  };
  const line = computeLine({
    month: m,
    components,
    pfApplicable: structure.pfApplicable,
    esiApplicable: structure.esiApplicable,
    days,
    inputs: EMPTY_INPUTS,
    ptState: ptStateFor(employee, structure, states),
    monthlyTds: 0,
    epsEligible: isEpsEligible(employee, lwdKey, settings),
    advanceDue: [],
  }, settings);
  notes.push(...line.notes.filter(n => !n.includes('TDS')));

  const service = serviceLength(hireKey, lwdKey);
  const encashment = {
    days: inputs.leaveEncashmentDays,
    rate: paise(components.basic / rules.encashmentDivisor),
    amount: Math.round((inputs.leaveEncashmentDays * components.basic) / rules.encashmentDivisor),
  };
  const gratuity = computeGratuity(rules, service, components.basic + components.da);
  if (!gratuity.eligible) notes.push(`Service under ${rules.gratuityMinYears} years: no gratuity`);
  if (gratuity.capped) notes.push('Gratuity capped at the statutory ceiling');

  const noticeAmount = inputs.noticeType === 'none' ? 0 : Math.round((inputs.noticeDays * monthlyGross) / rules.noticePayDivisor);
  const noticePay = { type: inputs.noticeType, days: inputs.noticeType === 'none' ? 0 : inputs.noticeDays, rate: paise(monthlyGross / rules.noticePayDivisor), amount: noticeAmount };
  const noticePaid = inputs.noticeType === 'pay' ? noticeAmount : 0;
  const noticeRecovered = inputs.noticeType === 'recover' ? noticeAmount : 0;

  const totalEarnings = paise(line.grossEarnings + encashment.amount + gratuity.amount + noticePaid + inputs.otherEarnings);
  const beforeAdvances = paise(line.deductions.pf + line.deductions.esi + line.deductions.pt + inputs.tds + noticeRecovered + inputs.otherDeductions);

  // Open advances are recovered from what is left, never taking the net below zero.
  let available = paise(totalEarnings - beforeAdvances);
  const items: { advance: Types.ObjectId; number: string; amount: number }[] = [];
  let unrecovered = 0;
  for (const a of await outstandingAdvances(employee._id as Types.ObjectId)) {
    const amount = paise(Math.min(a.balance, Math.max(0, available)));
    if (amount > 0) items.push({ advance: a.advance, number: a.number, amount });
    unrecovered = paise(unrecovered + a.balance - amount);
    available = paise(available - amount);
  }
  if (unrecovered > 0) notes.push(`Dues do not cover the advance balance: ${unrecovered} stays outstanding`);
  const advanceTotal = paise(items.reduce((t, i) => t + i.amount, 0));
  const totalDeductions = paise(beforeAdvances + advanceTotal);
  const netPayable = paise(totalEarnings - totalDeductions);
  if (netPayable < 0) notes.push('Recoveries exceed the dues: the net payable is negative');

  const statement: ISettlementStatement = {
    pendingSalary: {
      days: inputs.pendingSalaryDays,
      calendarDays,
      earnings: {
        basic: line.earnings.basic,
        da: line.earnings.da,
        hra: line.earnings.hra,
        conveyance: line.earnings.conveyance,
        specialAllowance: line.earnings.specialAllowance,
        otherAllowances: line.earnings.otherAllowances,
      },
      gross: line.grossEarnings,
      pf: line.deductions.pf,
      esi: line.deductions.esi,
      pt: line.deductions.pt,
      tds: inputs.tds,
      employer: line.employer,
    },
    leaveEncashment: encashment,
    gratuity,
    noticePay,
    advanceRecovery: { amount: advanceTotal, items },
    otherEarnings: inputs.otherEarnings,
    otherDeductions: inputs.otherDeductions,
    totalEarnings,
    totalDeductions,
    netPayable,
  };

  return {
    employee,
    structure,
    components,
    monthlyGross,
    statement,
    service,
    notes,
  };
};

const applyStatement = (doc: IFinalSettlement, built: Awaited<ReturnType<typeof buildStatement>>, lwdKey: string, inputs: ISettlementInputs, actor: Actor) => {
  doc.lastWorkingDay = keyToDate(lwdKey);
  doc.employeeSnapshot = {
    employeeId: built.employee.employeeId,
    name: fullName(built.employee),
    department: built.employee.department,
    designation: built.employee.jobTitle || built.employee.position,
    dateOfJoining: built.employee.hireDate,
  };
  doc.structure = built.structure._id as Types.ObjectId;
  doc.monthly = built.components;
  doc.monthlyGross = built.monthlyGross;
  doc.pfApplicable = built.structure.pfApplicable;
  doc.esiApplicable = built.structure.esiApplicable;
  doc.service = built.service;
  doc.inputs = inputs;
  doc.statement = built.statement;
  doc.notes = built.notes;
  doc.preparedBy = actor._id as Types.ObjectId;
  doc.preparedAt = new Date();
};

export const createSettlement = async (employeeId: string, lwdKey: string, inputs: ISettlementInputs, actor: Actor) => {
  const live = await FinalSettlement.findOne({ employee: employeeId, status: { $ne: 'cancelled' } }).select('number').lean();
  if (live) throw new PayrollError(`Settlement ${live.number} already exists for this employee`, 409);
  const settings = await PayrollSettings.getSettings();
  const built = await buildStatement(employeeId, lwdKey, inputs, settings);

  const doc = new FinalSettlement({
    number: await generateDocumentNumber('FNF'),
    employee: built.employee._id,
    status: 'draft',
    createdBy: actor._id,
  });
  applyStatement(doc, built, lwdKey, inputs, actor);
  await doc.save();
  logger.info('Settlement created', { settlementId: String(doc._id), number: doc.number, userId: String(actor._id) });
  return doc;
};

const loadSettlement = async (id: string, session?: ClientSession) => {
  const doc = await FinalSettlement.findById(id).session(session || null);
  if (!doc) throw new PayrollError('Settlement not found', 404);
  return doc;
};

const requireStatus = (doc: IFinalSettlement, allowed: IFinalSettlement['status'][], action: string) => {
  if (!allowed.includes(doc.status)) throw new PayrollError(`A ${doc.status} settlement cannot be ${action}`, 409);
};

export const updateSettlement = async (id: string, lwdKey: string, inputs: ISettlementInputs, actor: Actor) => {
  const doc = await loadSettlement(id);
  requireStatus(doc, ['draft'], 'edited');
  const settings = await PayrollSettings.getSettings();
  const built = await buildStatement(String(doc.employee), lwdKey, inputs, settings);
  applyStatement(doc, built, lwdKey, inputs, actor);
  await doc.save();
  return doc;
};

export const approveSettlement = async (id: string, actor: Actor, actorIsAdmin: boolean) => {
  const doc = await loadSettlement(id);
  requireStatus(doc, ['draft'], 'approved');
  if (!actorIsAdmin && doc.preparedBy && String(doc.preparedBy) === String(actor._id)) {
    throw new PayrollError('You prepared this settlement. Another approver must approve it.', 403);
  }
  if (doc.statement.netPayable < 0) throw new PayrollError('Recoveries exceed the dues. Adjust the settlement before approving.');
  if (!(doc.statement.totalEarnings > 0)) throw new PayrollError('The settlement has nothing to pay or recover');
  doc.status = 'approved';
  doc.approvedBy = actor._id as Types.ObjectId;
  doc.approvedAt = new Date();
  await doc.save();
  logger.info('Settlement approved', { settlementId: id, number: doc.number, userId: String(actor._id) });
  return doc;
};

export const reopenSettlement = async (id: string, actor: Actor) => {
  const doc = await loadSettlement(id);
  requireStatus(doc, ['approved'], 'reopened');
  doc.status = 'draft';
  doc.approvedBy = undefined;
  doc.approvedAt = undefined;
  await doc.save();
  logger.info('Settlement reopened', { settlementId: id, number: doc.number, userId: String(actor._id) });
  return doc;
};

/** Posts the settlement journal and recovers the advance balances, in one transaction. */
export const postSettlement = async (id: string, actor: Actor) => {
  const doc = await inTransaction(async session => {
    const current = await loadSettlement(id, session);
    requireStatus(current, ['approved'], 'posted');
    const s = current.statement;
    const lwdKey = current.lastWorkingDay.toISOString().slice(0, 10);
    const [y, m] = lwdKey.split('-').map(Number);
    const employer = s.pendingSalary.employer;

    const entry = await postJournal({
      date: journalDate(lwdKey),
      description: `Full and final settlement ${current.number}: ${current.employeeSnapshot.name}`,
      reference: current.number,
      sourceType: 'PAYROLL',
      sourceId: current._id as Types.ObjectId,
      createdBy: actor._id,
      session,
      lines: salaryAccrualLines({
        gross: s.totalEarnings,
        employeePf: s.pendingSalary.pf,
        employeeEsi: s.pendingSalary.esi,
        pt: s.pendingSalary.pt,
        tds: s.pendingSalary.tds,
        advance: s.advanceRecovery.amount,
        recoveries: (s.noticePay.type === 'recover' ? s.noticePay.amount : 0) + s.otherDeductions,
        net: s.netPayable,
        employerPf: employer.epf + employer.eps + employer.edli + employer.pfAdmin,
        employerEsi: employer.esi,
      }),
    });

    await applyAdvanceRecoveries(
      s.advanceRecovery.items,
      { source: 'settlement', settlement: current._id as Types.ObjectId, year: y, month: m },
      session
    );

    current.status = 'posted';
    current.postedBy = actor._id as Types.ObjectId;
    current.postedAt = new Date();
    current.journalEntry = entry._id;
    await current.save({ session });
    return current;
  });
  logger.info('Settlement posted', { settlementId: id, number: doc.number, userId: String(actor._id) });
  return doc;
};

/** Reverses a posted (unpaid) settlement's journal and advance recoveries; it goes back to draft. */
export const reverseSettlement = async (id: string, reason: string, actor: Actor) => {
  const doc = await inTransaction(async session => {
    const current = await loadSettlement(id, session);
    requireStatus(current, ['posted'], 'reversed');
    await reverseJournal(current.journalEntry!, actor._id, reason, session);
    await undoAdvanceRecoveries({ settlement: current._id as Types.ObjectId }, session);
    current.status = 'draft';
    current.journalEntry = undefined;
    current.postedBy = undefined;
    current.postedAt = undefined;
    current.approvedBy = undefined;
    current.approvedAt = undefined;
    await current.save({ session });
    return current;
  });
  logger.info('Settlement reversed', { settlementId: id, number: doc.number, userId: String(actor._id) });
  return doc;
};

export const paySettlement = async (id: string, input: { paymentDate: string; bankReference: string }, actor: Actor) => {
  const doc = await inTransaction(async session => {
    const current = await loadSettlement(id, session);
    requireStatus(current, ['posted'], 'marked paid');
    if (current.statement.netPayable > 0) {
      const entry = await postJournal({
        date: journalDate(input.paymentDate),
        description: `Payment of full and final settlement ${current.number}`,
        reference: input.bankReference,
        sourceType: 'PAYROLL',
        sourceId: current._id as Types.ObjectId,
        createdBy: actor._id,
        session,
        lines: salaryPaymentLines(current.statement.netPayable),
      });
      current.paymentJournalEntry = entry._id;
    }
    current.status = 'paid';
    current.paymentDate = keyToDate(input.paymentDate);
    current.bankReference = input.bankReference;
    current.paidBy = actor._id as Types.ObjectId;
    current.paidAt = new Date();
    await current.save({ session });
    return current;
  });
  logger.info('Settlement paid', { settlementId: id, number: doc.number, userId: String(actor._id) });
  return doc;
};

export const cancelSettlement = async (id: string, reason: string, actor: Actor) => {
  const doc = await loadSettlement(id);
  requireStatus(doc, ['draft', 'approved'], 'cancelled');
  doc.status = 'cancelled';
  doc.cancelledBy = actor._id as Types.ObjectId;
  doc.cancelledAt = new Date();
  doc.cancelReason = reason;
  await doc.save();
  logger.info('Settlement cancelled', { settlementId: id, number: doc.number, userId: String(actor._id) });
  return doc;
};
