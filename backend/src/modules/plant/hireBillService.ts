import { ClientSession, Types } from 'mongoose';
import EquipmentLog from './EquipmentLog';
import EquipmentDeployment from './EquipmentDeployment';
import { IEquipment, RateBasis } from './Equipment';
import { IHireBillLine } from './HireBill';
import { getOrganizationSettings } from '../organization/profile/profileService';
import { PlantError, addDays, daysInMonth, round2, round4 } from './plantHelpers';

export interface HireBillComputation {
  rateBasis: RateBasis;
  rate: number;
  minimumBilling: number;
  lines: IHireBillLine[];
  logIds: Types.ObjectId[];
  taxableAmount: number;
  gstRate: number;
  supplyType: 'intra-state' | 'inter-state' | 'exempt';
  companyState?: string;
  vendorState?: string;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  totals: { actualQuantity: number; minimumQuantity: number; minimumAdjustment: number; pendingLogs: number };
}

interface ProjectTally {
  project: Types.ObjectId;
  logIds: Types.ObjectId[];
  workingHours: number;
  billableDays: number;
  monthFraction: number;
  onHireDays: number;
  minimum: number;
}

const normaliseState = (value?: string) => (value || '').toLowerCase().replace(/[^a-z]/g, '');

/**
 * Intra-state supply (CGST + SGST) when supplier and recipient are in the same state, else
 * inter-state (IGST). GSTINs settle it when both are known (the first two digits are the state
 * code); otherwise the state names are compared.
 */
const supplyTypeFor = (company: { state?: string; gstin?: string }, vendor: { state?: string; gstin?: string }) => {
  const companyCode = /^\d{2}/.test(company.gstin || '') ? company.gstin!.slice(0, 2) : null;
  const vendorCode = /^\d{2}/.test(vendor.gstin || '') ? vendor.gstin!.slice(0, 2) : null;
  if (companyCode && vendorCode) return companyCode === vendorCode ? 'intra-state' : 'inter-state';
  if (normaliseState(company.state) && normaliseState(vendor.state)) {
    return normaliseState(company.state) === normaliseState(vendor.state) ? 'intra-state' : 'inter-state';
  }
  return null;
};

/**
 * Works out a hire bill for one hired machine over [periodFrom, periodTo] from its approved logs
 * that are not yet on a bill.
 *
 * Quantity in the rate basis, per project:
 * - hour: working hours logged.
 * - day: days logged with the machine available (working or idle hours); full-breakdown days are
 *   not billed.
 * - month: those available days as a fraction of their calendar month (pro rata).
 *
 * Minimum billing (hour and day bases) is a monthly minimum in rate units, pro-rated by the
 * calendar days the machine was on hire (deployed, less days logged as wholly broken down) in the
 * period. When the period's actual quantity falls short of it, the shortfall is billed and shared
 * across projects by their on-hire days.
 */
export const computeHireBill = async (
  equipment: IEquipment,
  periodFrom: string,
  periodTo: string,
  gstRateOverride: number | undefined,
  session?: ClientSession
): Promise<HireBillComputation> => {
  const hire = equipment.hire;
  if (equipment.ownership !== 'hired' || !hire?.rateBasis || hire.rate === undefined || hire.rate === null) {
    throw new PlantError(400, 'Only hired equipment with a rate basis and rate can be billed');
  }
  const basis = hire.rateBasis;
  const rate = hire.rate;
  const minimumBilling = basis === 'month' ? 0 : hire.minimumBilling || 0;

  const [logs, deployments, pendingLogs] = await Promise.all([
    EquipmentLog.find({ equipment: equipment._id, status: 'approved', hireBill: null, date: { $gte: periodFrom, $lte: periodTo } })
      .select('project date workingHours idleHours')
      .session(session || null)
      .lean(),
    EquipmentDeployment.find({
      equipment: equipment._id,
      fromDate: { $lte: periodTo },
      $or: [{ toDate: null }, { toDate: { $gte: periodFrom } }]
    })
      .select('project fromDate toDate')
      .session(session || null)
      .lean(),
    EquipmentLog.countDocuments({ equipment: equipment._id, status: 'submitted', date: { $gte: periodFrom, $lte: periodTo } }).session(session || null)
  ]);

  const tallies = new Map<string, ProjectTally>();
  const tally = (project: Types.ObjectId) => {
    const key = String(project);
    if (!tallies.has(key)) {
      tallies.set(key, { project, logIds: [], workingHours: 0, billableDays: 0, monthFraction: 0, onHireDays: 0, minimum: 0 });
    }
    return tallies.get(key)!;
  };

  // Days logged as wholly broken down: not billed, and not counted as on hire for the minimum
  const downDays = new Set<string>();
  for (const log of logs) {
    const t = tally(log.project as Types.ObjectId);
    t.logIds.push(log._id as Types.ObjectId);
    t.workingHours += log.workingHours;
    if (log.workingHours + (log.idleHours || 0) > 0) {
      t.billableDays += 1;
      t.monthFraction += 1 / daysInMonth(log.date);
    } else {
      downDays.add(log.date);
    }
  }

  for (const deployment of deployments) {
    const t = tally(deployment.project as Types.ObjectId);
    const start = deployment.fromDate > periodFrom ? deployment.fromDate : periodFrom;
    const end = deployment.toDate && deployment.toDate < periodTo ? deployment.toDate : periodTo;
    for (let day = start; day <= end; day = addDays(day, 1)) {
      if (downDays.has(day)) continue;
      t.onHireDays += 1;
      if (minimumBilling > 0) t.minimum += minimumBilling / daysInMonth(day);
    }
  }

  const actualOf = (t: ProjectTally) =>
    basis === 'hour' ? t.workingHours : basis === 'day' ? t.billableDays : t.monthFraction;
  const all = Array.from(tallies.values());
  const totalActual = all.reduce((sum, t) => sum + actualOf(t), 0);
  const totalMinimum = all.reduce((sum, t) => sum + t.minimum, 0);
  const shortfall = Math.max(0, totalMinimum - totalActual);

  const lines: IHireBillLine[] = [];
  const logIds: Types.ObjectId[] = [];
  for (const t of all) {
    const actualQuantity = round4(actualOf(t));
    const minimumAdjustment = shortfall > 0 && totalMinimum > 0 ? round4((shortfall * t.minimum) / totalMinimum) : 0;
    const quantity = round4(actualQuantity + minimumAdjustment);
    logIds.push(...t.logIds);
    if (quantity <= 0) continue;
    lines.push({
      project: t.project,
      logCount: t.logIds.length,
      workingHours: round2(t.workingHours),
      billableDays: t.billableDays,
      onHireDays: t.onHireDays,
      actualQuantity,
      minimumAdjustment,
      quantity,
      amount: round2(quantity * rate)
    });
  }

  const taxableAmount = round2(lines.reduce((sum, line) => sum + line.amount, 0));
  if (taxableAmount <= 0) {
    throw new PlantError(400, 'Nothing to bill: no approved, unbilled logs or on-hire days in this period');
  }

  const gstRate = gstRateOverride ?? hire.gstRate ?? 18;
  let supplyType: HireBillComputation['supplyType'] = 'exempt';
  let companyState: string | undefined;
  let cgst = 0;
  let sgst = 0;
  let igst = 0;
  if (gstRate > 0) {
    const settings = await getOrganizationSettings();
    companyState = settings.address?.state || undefined;
    const type = supplyTypeFor({ state: companyState, gstin: settings.gstin }, { state: hire.vendorState, gstin: hire.vendorGstin });
    if (!type) {
      throw new PlantError(400, 'Set the company state (Organization, Profile) and the vendor state or GSTIN on the hire terms to work out GST');
    }
    supplyType = type;
    if (type === 'intra-state') {
      cgst = round2((taxableAmount * gstRate) / 200);
      sgst = cgst;
    } else {
      igst = round2((taxableAmount * gstRate) / 100);
    }
  }

  return {
    rateBasis: basis,
    rate,
    minimumBilling,
    lines,
    logIds,
    taxableAmount,
    gstRate,
    supplyType,
    companyState,
    vendorState: hire.vendorState,
    cgst,
    sgst,
    igst,
    totalAmount: round2(taxableAmount + cgst + sgst + igst),
    totals: {
      actualQuantity: round4(totalActual),
      minimumQuantity: round4(totalMinimum),
      minimumAdjustment: round4(shortfall),
      pendingLogs
    }
  };
};
