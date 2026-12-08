import { Request, Response } from 'express';
import { LEAVE_TYPES } from '../leave/Leave';
import { logger } from '../../../utils/logger';
import PayrollSettings, { IPayrollSettings, IPtSlab } from './PayrollSettings';
import { parseText, sendError } from './payrollHelpers';

const view = (s: IPayrollSettings) => ({
  pf: s.pf,
  esi: s.esi,
  ptSlabs: s.ptSlabs,
  ptConfigured: s.ptSlabs.length > 0,
  unpaidLeaveTypes: s.unpaidLeaveTypes,
  unmarkedDays: s.unmarkedDays,
  settlement: s.settlement,
  leaveTypes: LEAVE_TYPES,
  updatedAt: s.updatedAt,
});

type Bounds = [number, number];

/** Reads numeric fields of `source` into `target`, each within its bounds; returns an error or null. */
const readNumbers = (source: any, target: any, fields: Record<string, Bounds>, section: string): string | null => {
  for (const [field, [min, max]] of Object.entries(fields)) {
    if (source[field] === undefined) continue;
    const n = Number(source[field]);
    if (!Number.isFinite(n) || n < min || n > max) return `${section}.${field} must be between ${min} and ${max}`;
    target[field] = n;
  }
  return null;
};

const readSlabs = (raw: unknown): { slabs?: IPtSlab[]; error?: string } => {
  if (!Array.isArray(raw)) return { error: 'ptSlabs must be a list' };
  if (raw.length > 500) return { error: 'At most 500 Professional Tax slabs' };
  const slabs: IPtSlab[] = [];
  for (const [i, s] of raw.entries()) {
    const at = `PT slab ${i + 1}`;
    const state = parseText(s?.state, 60);
    if (!state) return { error: `${at}: state is required (up to 60 characters)` };
    const fromAmount = Number(s?.fromAmount);
    const hasTo = s?.toAmount !== null && s?.toAmount !== undefined && s?.toAmount !== '';
    const toAmount = hasTo ? Number(s.toAmount) : null;
    const monthlyTax = Number(s?.monthlyTax);
    const hasFeb = s?.februaryTax !== null && s?.februaryTax !== undefined && s?.februaryTax !== '';
    const februaryTax = hasFeb ? Number(s.februaryTax) : null;
    if (!Number.isFinite(fromAmount) || fromAmount < 0 || fromAmount > 10_000_000) return { error: `${at}: from amount is not valid` };
    if (toAmount !== null && (!Number.isFinite(toAmount) || toAmount < fromAmount || toAmount > 10_000_000)) {
      return { error: `${at}: to amount must be at least the from amount` };
    }
    if (!Number.isFinite(monthlyTax) || monthlyTax < 0 || monthlyTax > 10_000) return { error: `${at}: monthly tax must be 0 to 10000` };
    if (februaryTax !== null && (!Number.isFinite(februaryTax) || februaryTax < 0 || februaryTax > 10_000)) {
      return { error: `${at}: February tax must be 0 to 10000` };
    }
    slabs.push({ state, fromAmount, toAmount, monthlyTax, februaryTax });
  }

  // Slabs of one state may not overlap.
  const byState = new Map<string, IPtSlab[]>();
  for (const s of slabs) {
    const key = s.state.toLowerCase();
    byState.set(key, [...(byState.get(key) || []), s]);
  }
  for (const list of byState.values()) {
    const sorted = [...list].sort((a, b) => a.fromAmount - b.fromAmount);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      if (prev.toAmount === null || prev.toAmount === undefined || prev.toAmount >= sorted[i].fromAmount) {
        return { error: `${sorted[i].state}: slabs from ${prev.fromAmount} and ${sorted[i].fromAmount} overlap` };
      }
    }
  }
  return { slabs };
};

// Read by anyone with payroll.view: the run grid and settlement statements explain themselves with it.
export const getPayrollSettings = async (_req: Request, res: Response) => {
  try {
    res.json({ success: true, data: view(await PayrollSettings.getSettings()) });
  } catch (error) {
    sendError(res, error, 'Get payroll settings error', 'Error fetching payroll settings');
  }
};

// Applies to runs computed from now on; posted runs keep their figures.
export const updatePayrollSettings = async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const settings = await PayrollSettings.getSettings();
    const current = settings.toObject();
    const fail = (message: string) => res.status(400).json({ success: false, message });

    if (body.pf !== undefined) {
      const pf: any = { ...current.pf };
      const error = readNumbers(body.pf, pf, {
        employeeRate: [0, 100], employerRate: [0, 100], epsRate: [0, 100], edliRate: [0, 100], adminChargesRate: [0, 100],
        wageCeiling: [0, 10_000_000], epsAgeLimit: [0, 100],
      }, 'pf');
      if (error) return fail(error);
      if (body.pf.computeOnActualBasic !== undefined) pf.computeOnActualBasic = body.pf.computeOnActualBasic === true;
      if (pf.epsRate > pf.employerRate) return fail('The EPS rate cannot exceed the employer PF rate');
      settings.pf = pf;
    }
    if (body.esi !== undefined) {
      const esi: any = { ...current.esi };
      const error = readNumbers(body.esi, esi, { employeeRate: [0, 100], employerRate: [0, 100], wageCeiling: [0, 10_000_000] }, 'esi');
      if (error) return fail(error);
      settings.esi = esi;
    }
    if (body.ptSlabs !== undefined) {
      const { slabs, error } = readSlabs(body.ptSlabs);
      if (error) return fail(error);
      settings.ptSlabs = slabs as any;
    }
    if (body.unpaidLeaveTypes !== undefined) {
      if (!Array.isArray(body.unpaidLeaveTypes) || body.unpaidLeaveTypes.some((t: unknown) => !LEAVE_TYPES.includes(t as any))) {
        return fail(`unpaidLeaveTypes must list leave types from: ${LEAVE_TYPES.join(', ')}`);
      }
      settings.unpaidLeaveTypes = Array.from(new Set(body.unpaidLeaveTypes)) as any;
    }
    if (body.unmarkedDays !== undefined) {
      if (!['lop', 'present'].includes(body.unmarkedDays)) return fail("unmarkedDays must be 'lop' or 'present'");
      settings.unmarkedDays = body.unmarkedDays;
    }
    if (body.settlement !== undefined) {
      const rules: any = { ...current.settlement };
      const error = readNumbers(body.settlement, rules, {
        encashmentDivisor: [1, 31], gratuityDays: [0, 31], gratuityDivisor: [1, 31], gratuityMinYears: [0, 50],
        gratuityCap: [0, 100_000_000], noticePayDivisor: [1, 31],
      }, 'settlement');
      if (error) return fail(error);
      settings.settlement = rules;
    }

    settings.updatedBy = req.user._id as any;
    await settings.save();
    PayrollSettings.invalidateCache();
    logger.info('Payroll settings updated', { userId: String(req.user._id) });
    res.json({ success: true, data: view(settings) });
  } catch (error) {
    sendError(res, error, 'Update payroll settings error', 'Error updating payroll settings');
  }
};
