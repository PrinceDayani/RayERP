import { Types } from 'mongoose';
import Equipment from './Equipment';
import EquipmentLog from './EquipmentLog';
import MaintenancePlan from './MaintenancePlan';
import { addDays, daysInclusive, today } from './plantHelpers';

export interface DueService {
  planId: string;
  title: string;
  basis: 'meter' | 'days';
  interval: number;
  equipment: { _id: string; code: string; name: string; meterType: 'hours' | 'km' };
  state: 'overdue' | 'due-soon';
  nextDueOn?: string | null;
  nextDueMeter?: number | null;
  currentMeter?: number | null;
  // For meter plans: when the machine should reach the due reading at its recent daily usage
  projectedDueOn?: string | null;
  daysLeft: number | null;
}

export interface ExpiringDocument {
  equipment: { _id: string; code: string; name: string; status: string };
  type: string;
  number?: string;
  expiresOn: string;
  daysLeft: number;
}

const USAGE_WINDOW_DAYS = 30;

/**
 * Active plans due within [horizonDays] or overdue, on machines not disposed of. Day plans use
 * their next due date. Meter plans compare the latest logged reading with the due reading and
 * project the due date from the average daily meter movement over the last 30 days.
 */
export const computeDueServices = async (horizonDays = 7, equipmentId?: Types.ObjectId): Promise<DueService[]> => {
  const day = today();
  const horizon = addDays(day, horizonDays);
  const plans = await MaintenancePlan.find({ active: true, ...(equipmentId ? { equipment: equipmentId } : {}) })
    .populate('equipment', 'code name meterType status')
    .lean();
  const live = plans.filter(plan => plan.equipment && (plan.equipment as any).status !== 'disposed');

  const meterEquipment = Array.from(new Set(live.filter(p => p.basis === 'meter').map(p => String((p.equipment as any)._id))))
    .map(id => new Types.ObjectId(id));
  const readings = new Map<string, { meter: number; usagePerDay: number }>();
  if (meterEquipment.length > 0) {
    const since = addDays(day, -USAGE_WINDOW_DAYS);
    const [latest, usage] = await Promise.all([
      EquipmentLog.aggregate([
        { $match: { equipment: { $in: meterEquipment }, status: { $ne: 'rejected' } } },
        { $sort: { equipment: 1, date: -1 } },
        { $group: { _id: '$equipment', meter: { $first: '$meterEnd' } } }
      ]),
      EquipmentLog.aggregate([
        { $match: { equipment: { $in: meterEquipment }, status: { $ne: 'rejected' }, date: { $gt: since, $lte: day } } },
        { $group: { _id: '$equipment', run: { $sum: { $subtract: ['$meterEnd', '$meterStart'] } } } }
      ])
    ]);
    latest.forEach(row => readings.set(String(row._id), { meter: row.meter, usagePerDay: 0 }));
    usage.forEach(row => {
      const entry = readings.get(String(row._id));
      if (entry) entry.usagePerDay = row.run / USAGE_WINDOW_DAYS;
    });
  }

  const due: DueService[] = [];
  for (const plan of live) {
    const equipment = plan.equipment as any;
    const base = {
      planId: String(plan._id),
      title: plan.title,
      basis: plan.basis,
      interval: plan.interval,
      equipment: { _id: String(equipment._id), code: equipment.code, name: equipment.name, meterType: equipment.meterType }
    };
    if (plan.basis === 'days') {
      if (!plan.nextDueOn || plan.nextDueOn > horizon) continue;
      due.push({
        ...base,
        state: plan.nextDueOn < day ? 'overdue' : 'due-soon',
        nextDueOn: plan.nextDueOn,
        daysLeft: daysInclusive(day, plan.nextDueOn) - 1
      });
      continue;
    }
    if (plan.nextDueMeter === null || plan.nextDueMeter === undefined) continue;
    const reading = readings.get(String(equipment._id));
    if (!reading) continue;
    const remaining = plan.nextDueMeter - reading.meter;
    if (remaining <= 0) {
      due.push({ ...base, state: 'overdue', nextDueMeter: plan.nextDueMeter, currentMeter: reading.meter, projectedDueOn: null, daysLeft: 0 });
      continue;
    }
    if (reading.usagePerDay <= 0) continue;
    const daysLeft = Math.ceil(remaining / reading.usagePerDay);
    if (daysLeft > horizonDays) continue;
    due.push({
      ...base,
      state: 'due-soon',
      nextDueMeter: plan.nextDueMeter,
      currentMeter: reading.meter,
      projectedDueOn: addDays(day, daysLeft),
      daysLeft
    });
  }
  return due.sort((a, b) => (a.daysLeft ?? 0) - (b.daysLeft ?? 0));
};

/** Insurance, fitness, PUC and permits expiring within [withinDays] or already expired. */
export const computeExpiringDocuments = async (withinDays = 30): Promise<ExpiringDocument[]> => {
  const day = today();
  const limit = addDays(day, withinDays);
  const machines = await Equipment.find({ status: { $ne: 'disposed' }, 'documents.expiresOn': { $lte: limit } })
    .select('code name status documents')
    .lean();
  const rows: ExpiringDocument[] = [];
  for (const machine of machines) {
    for (const doc of machine.documents || []) {
      if (doc.expiresOn > limit) continue;
      rows.push({
        equipment: { _id: String(machine._id), code: machine.code, name: machine.name, status: machine.status },
        type: doc.type,
        number: doc.number,
        expiresOn: doc.expiresOn,
        daysLeft: daysInclusive(day, doc.expiresOn) - 1
      });
    }
  }
  return rows.sort((a, b) => a.expiresOn.localeCompare(b.expiresOn));
};
