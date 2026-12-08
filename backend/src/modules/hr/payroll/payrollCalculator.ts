import { Types } from 'mongoose';
import { IEsiRates, IPfRates, IPtSlab } from './PayrollSettings';
import { IAllowance } from './SalaryStructure';
import { paise } from './payrollHelpers';

// Pure salary arithmetic: no database access, so a line can be recalculated from what the payslip
// already stores. Earnings are rounded to the rupee; PF to the nearest rupee; ESI up to the next
// rupee (ESI rules); everything else is kept to the paisa.

export interface SalaryComponents {
  basic: number;
  da: number;
  hra: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowances: IAllowance[];
}

export interface StatutoryRates {
  pf: IPfRates;
  esi: IEsiRates;
  ptSlabs: IPtSlab[];
}

export interface DayCounts {
  calendarDays: number;
  employmentDays: number;
  weeklyOffs: number;
  holidays: number;
  workingDays: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  computedLopDays: number;
  offDaysWorked: number;
}

export interface LineInputs {
  overtime: number;
  arrears: number;
  otherEarnings: number;
  otherDeductions: number;
  lopOverride?: number | null;
  note?: string;
}

export interface AdvanceDue {
  advance: Types.ObjectId;
  number: string;
  scheduled: number;
}

export interface LineContext {
  month: number;
  components: SalaryComponents;
  pfApplicable: boolean;
  esiApplicable: boolean;
  days: DayCounts;
  inputs: LineInputs;
  ptState?: string;
  monthlyTds: number;
  epsEligible: boolean;
  advanceDue: AdvanceDue[];
}

export interface PfResult {
  pfWages: number;
  epfWages: number;
  epsWages: number;
  edliWages: number;
  employee: number;
  epf: number;
  eps: number;
  edli: number;
  admin: number;
}

export interface EsiResult {
  covered: boolean;
  wages: number;
  employee: number;
  employer: number;
}

export interface LineResult {
  lopDays: number;
  payableDays: number;
  earnings: SalaryComponents & { overtime: number; arrears: number; otherEarnings: number };
  grossEarnings: number;
  statutory: { pfWages: number; epfWages: number; epsWages: number; edliWages: number; esiWages: number; esiCovered: boolean };
  deductions: { pf: number; esi: number; pt: number; tds: number; advance: number; other: number };
  advanceRecoveries: { advance: Types.ObjectId; number: string; amount: number }[];
  totalDeductions: number;
  netPay: number;
  employer: { epf: number; eps: number; edli: number; pfAdmin: number; esi: number };
  notes: string[];
}

export const EMPTY_INPUTS: LineInputs = { overtime: 0, arrears: 0, otherEarnings: 0, otherDeductions: 0, lopOverride: null };

const sum = (values: number[]) => values.reduce((a, b) => a + (Number(b) || 0), 0);

/** Contracted monthly gross of a salary structure. */
export const componentsGross = (c: SalaryComponents): number =>
  paise(c.basic + c.da + c.hra + c.conveyance + c.specialAllowance + sum((c.otherAllowances || []).map(a => a.amount)));

const ceilRupee = (value: number) => Math.ceil(paise(value));

/** Each component scaled by days paid over days in the month, to the rupee. */
export const prorate = (c: SalaryComponents, payableDays: number, calendarDays: number): SalaryComponents => {
  const factor = calendarDays > 0 ? Math.max(0, payableDays) / calendarDays : 0;
  const earn = (value: number) => Math.round((Number(value) || 0) * factor);
  return {
    basic: earn(c.basic),
    da: earn(c.da),
    hra: earn(c.hra),
    conveyance: earn(c.conveyance),
    specialAllowance: earn(c.specialAllowance),
    otherAllowances: (c.otherAllowances || []).map(a => ({ name: a.name, amount: earn(a.amount) })),
  };
};

/**
 * EPF, EPS, EDLI and admin charges on PF wages (earned basic + DA). EPF wages are capped at the
 * wage ceiling unless computeOnActualBasic; EPS and EDLI wages are always capped. The employer's
 * share is split: EPS gets epsRate of EPS wages, the rest of the employer rate goes to EPF.
 */
export const computePf = (rates: IPfRates, pfWages: number, epsEligible: boolean): PfResult => {
  const wages = Math.max(0, Math.round(pfWages));
  if (wages === 0) return { pfWages: 0, epfWages: 0, epsWages: 0, edliWages: 0, employee: 0, epf: 0, eps: 0, edli: 0, admin: 0 };
  const capped = Math.min(wages, rates.wageCeiling);
  const epfWages = rates.computeOnActualBasic ? wages : capped;
  const epsWages = epsEligible ? capped : 0;
  const employee = Math.round((epfWages * rates.employeeRate) / 100);
  const employerTotal = Math.round((epfWages * rates.employerRate) / 100);
  const eps = Math.min(Math.round((epsWages * rates.epsRate) / 100), employerTotal);
  return {
    pfWages: wages,
    epfWages,
    epsWages,
    edliWages: capped,
    employee,
    epf: employerTotal - eps,
    eps,
    edli: Math.round((capped * rates.edliRate) / 100),
    admin: Math.round((epfWages * rates.adminChargesRate) / 100),
  };
};

/** ESI on the month's gross, for an employee whose contracted gross is within the ceiling. */
export const computeEsi = (rates: IEsiRates, applicable: boolean, contractedGross: number, gross: number): EsiResult => {
  const covered = applicable && contractedGross <= rates.wageCeiling;
  if (!covered || gross <= 0) return { covered, wages: 0, employee: 0, employer: 0 };
  return {
    covered,
    wages: paise(gross),
    employee: ceilRupee((gross * rates.employeeRate) / 100),
    employer: ceilRupee((gross * rates.employerRate) / 100),
  };
};

const normaliseState = (value?: string) => (value || '').trim().toLowerCase();

/** Professional Tax from the state's slab for the month's gross; 0 with a note when it cannot apply. */
export const computePt = (slabs: IPtSlab[], state: string | undefined, gross: number, month: number): { amount: number; note?: string } => {
  if (!slabs.length) return { amount: 0, note: 'PT not configured' };
  if (gross <= 0) return { amount: 0 };
  if (!state) return { amount: 0, note: 'PT state not known' };
  const stateSlabs = slabs.filter(s => normaliseState(s.state) === normaliseState(state));
  if (!stateSlabs.length) return { amount: 0, note: `No PT slabs for ${state}` };
  const wage = Math.round(gross);
  const slab = stateSlabs.find(s => wage >= s.fromAmount && (s.toAmount === null || s.toAmount === undefined || wage <= s.toAmount));
  if (!slab) return { amount: 0 };
  const amount = month === 2 && slab.februaryTax !== null && slab.februaryTax !== undefined ? slab.februaryTax : slab.monthlyTax;
  return { amount: paise(amount) };
};

/** One employee's month: earnings, deductions, employer contributions and net pay. */
export const computeLine = (ctx: LineContext, rates: StatutoryRates): LineResult => {
  const notes: string[] = [];
  const { days, inputs } = ctx;

  const override = inputs.lopOverride;
  const lopSource = override !== null && override !== undefined ? override : days.computedLopDays;
  const lopDays = Math.min(Math.max(0, lopSource), days.employmentDays);
  const payableDays = Math.max(0, days.employmentDays - lopDays);

  const earned = prorate(ctx.components, payableDays, days.calendarDays);
  const earnings = {
    ...earned,
    overtime: paise(inputs.overtime),
    arrears: paise(inputs.arrears),
    otherEarnings: paise(inputs.otherEarnings),
  };
  const grossEarnings = paise(
    componentsGross(earned) + earnings.overtime + earnings.arrears + earnings.otherEarnings
  );

  const pf = ctx.pfApplicable
    ? computePf(rates.pf, earned.basic + earned.da, ctx.epsEligible)
    : computePf(rates.pf, 0, false);
  const esi = computeEsi(rates.esi, ctx.esiApplicable, componentsGross(ctx.components), grossEarnings);
  if (ctx.esiApplicable && !esi.covered) notes.push('Above the ESI wage ceiling: no ESI');

  const pt = computePt(rates.ptSlabs, ctx.ptState, grossEarnings, ctx.month);
  if (pt.note) notes.push(pt.note);

  const tds = grossEarnings > 0 ? paise(ctx.monthlyTds) : 0;
  if (!(ctx.monthlyTds > 0)) notes.push('No monthly TDS on the employee record');

  const other = paise(inputs.otherDeductions);

  // Advance instalments come last and only out of what is left, so net pay does not go negative.
  let available = paise(grossEarnings - pf.employee - esi.employee - pt.amount - tds - other);
  const advanceRecoveries: LineResult['advanceRecoveries'] = [];
  let shortfall = false;
  for (const due of ctx.advanceDue) {
    const amount = paise(Math.min(due.scheduled, Math.max(0, available)));
    if (amount < due.scheduled) shortfall = true;
    if (amount > 0) {
      advanceRecoveries.push({ advance: due.advance, number: due.number, amount });
      available = paise(available - amount);
    }
  }
  if (shortfall) notes.push('Advance instalment reduced: not enough pay to recover it in full');

  const advance = paise(sum(advanceRecoveries.map(r => r.amount)));
  const totalDeductions = paise(pf.employee + esi.employee + pt.amount + tds + advance + other);
  const netPay = paise(grossEarnings - totalDeductions);
  if (netPay < 0) notes.push('Deductions exceed earnings');

  return {
    lopDays,
    payableDays,
    earnings,
    grossEarnings,
    statutory: {
      pfWages: pf.pfWages,
      epfWages: pf.epfWages,
      epsWages: pf.epsWages,
      edliWages: pf.edliWages,
      esiWages: esi.wages,
      esiCovered: esi.covered,
    },
    deductions: { pf: pf.employee, esi: esi.employee, pt: pt.amount, tds, advance, other },
    advanceRecoveries,
    totalDeductions,
    netPay,
    employer: { epf: pf.epf, eps: pf.eps, edli: pf.edli, pfAdmin: pf.admin, esi: esi.employer },
    notes,
  };
};

/** Whole years, months and days of service from joining to the last working day, inclusive. */
export const serviceLength = (fromKey: string, toKey: string): { years: number; months: number; days: number } => {
  const [fy, fm, fd] = fromKey.split('-').map(Number);
  const [ty, tm, td] = toKey.split('-').map(Number);
  // The day after the last working day, so a full year of service reads as 1y 0m 0d.
  const end = new Date(Date.UTC(ty, tm - 1, td + 1));
  let years = end.getUTCFullYear() - fy;
  let months = end.getUTCMonth() + 1 - fm;
  let days = end.getUTCDate() - fd;
  if (days < 0) {
    months -= 1;
    days += new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 0)).getUTCDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  return { years: Math.max(0, years), months: Math.max(0, months), days: Math.max(0, days) };
};

/**
 * Gratuity under the Payment of Gratuity Act: gratuityDays / divisor x last wage (basic + DA) for
 * each completed year, a part-year over six months counting as a year, once the minimum service
 * is completed; capped at the statutory ceiling.
 */
export const computeGratuity = (
  rules: { gratuityDays: number; gratuityDivisor: number; gratuityMinYears: number; gratuityCap: number },
  service: { years: number; months: number; days: number },
  wage: number
) => {
  const eligible = service.years >= rules.gratuityMinYears;
  const years = service.years + (service.months > 6 || (service.months === 6 && service.days > 0) ? 1 : 0);
  if (!eligible || wage <= 0) return { eligible, years, wage: paise(wage), amount: 0, capped: false };
  const raw = Math.round((rules.gratuityDays / rules.gratuityDivisor) * wage * years);
  const capped = rules.gratuityCap > 0 && raw > rules.gratuityCap;
  return { eligible, years, wage: paise(wage), amount: capped ? rules.gratuityCap : raw, capped };
};
