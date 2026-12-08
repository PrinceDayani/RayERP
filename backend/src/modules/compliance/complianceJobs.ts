import cron from 'node-cron';
import ComplianceInstrument, { InstrumentType } from './ComplianceInstrument';
import ComplianceAlert, { AlertThreshold } from './ComplianceAlert';
import { RegisterRow, alertCandidates, daysUntil, todayUtc } from './complianceRegister';
import User from '../../models/User';
import Project from '../../models/Project';
import Tender from '../../models/Tender';
import { hasPermission } from '../../utils/effectivePermissions';
import { cronOptions, exclusive } from '../../utils/jobLock';
import { logger } from '../../utils/logger';
import { notify } from '../notifications/deliveryService';
import { NotificationPriority } from '../notifications/notificationTypes';

const TYPE_LABELS: Record<InstrumentType, string> = {
  'bid-security': 'Bid security / EMD',
  'performance-bg': 'Performance BG',
  'advance-bg': 'Advance BG',
  'retention-bg': 'Retention BG',
  'insurance-car': 'CAR insurance',
  'insurance-wc': 'WC insurance',
  'insurance-vehicle': 'Vehicle insurance',
  'insurance-other': 'Insurance policy',
  'licence-contractor-registration': 'Contractor registration',
  'licence-labour': 'Labour licence',
  'licence-gst': 'GST registration',
  'licence-pf-esi': 'PF / ESI registration',
  'licence-other': 'Licence / registration'
};

// Most urgent first: an instrument gets the tightest threshold it has reached.
const THRESHOLDS: Array<{ threshold: AlertThreshold; maxDays: number; priority: NotificationPriority }> = [
  { threshold: 'd7', maxDays: 7, priority: 'urgent' },
  { threshold: 'd15', maxDays: 15, priority: 'high' },
  { threshold: 'd30', maxDays: 30, priority: 'high' },
  { threshold: 'd60', maxDays: 60, priority: 'medium' }
];

const thresholdFor = (daysLeft: number): { threshold: AlertThreshold; priority: NotificationPriority } | null =>
  daysLeft < 0 ? { threshold: 'expired', priority: 'urgent' } : THRESHOLDS.find(t => daysLeft <= t.maxDays) ?? null;

const inr = (amount: number) =>
  amount.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const day = (date: Date) => date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Active users who hold compliance.manage through their role or a department. */
const complianceManagers = async (): Promise<string[]> => {
  const users = await User.find({ status: 'active' }).select('_id role').populate('role', 'name permissions level').lean();
  const holders: string[] = [];
  for (const user of users) {
    if (await hasPermission(user, 'compliance.manage')) holders.push(String(user._id));
  }
  return holders;
};

const describe = (row: RegisterRow, daysLeft: number, tenderNumber?: string) => {
  const label = TYPE_LABELS[row.type];
  const title =
    daysLeft < 0
      ? `${label} expired, not released`
      : daysLeft === 0
        ? `${label} expires today`
        : `${label} expires in ${daysLeft} day${daysLeft === 1 ? '' : 's'}`;
  const parts = [
    `${row.number || 'Unnumbered'} from ${row.issuer || 'issuer not recorded'}`,
    row.amount ? `for ${inr(row.amount)}` : '',
    row.beneficiary ? `in favour of ${row.beneficiary}` : '',
    `valid till ${day(new Date(row.validTill as Date))}`
  ].filter(Boolean);
  const message = `${parts.join(' ')}.${tenderNumber ? ` Tender ${tenderNumber}.` : ''}`;
  const link = row.source === 'register' ? `/dashboard/compliance/${row._id}` : `/dashboard/tenders/${row.tender}`;
  return { title, message, link };
};

/**
 * Daily: stores "expired" on records past their validity, then alerts compliance managers and
 * the linked project's managers at 60, 30, 15 and 7 days before expiry and once expired but not
 * released. Each (instrument, threshold, validity date) alerts once; re-running is harmless.
 */
export const runComplianceAlerts = async (): Promise<void> => {
  const today = todayUtc();

  const { modifiedCount: markedExpired } = await ComplianceInstrument.updateMany(
    { status: { $in: ['active', 'extended'] }, validTill: { $lt: today } },
    { $set: { status: 'expired' } }
  );

  const rows = await alertCandidates(today);
  if (rows.length === 0) {
    logger.info('Compliance alerts: nothing due', { markedExpired });
    return;
  }

  const projectIds = Array.from(new Set(rows.map(r => r.project).filter(Boolean).map(String)));
  const tenderIds = Array.from(new Set(rows.filter(r => r.source === 'tender').map(r => String(r.tender))));
  const [managers, projects, tenders] = await Promise.all([
    complianceManagers(),
    Project.find({ _id: { $in: projectIds } }).select('managers').lean(),
    Tender.find({ _id: { $in: tenderIds } }).select('tenderNumber').lean()
  ]);
  const projectManagers = new Map(projects.map(p => [String(p._id), (p.managers || []).map(String)]));
  const tenderNumbers = new Map(tenders.map(t => [String(t._id), t.tenderNumber]));

  let sent = 0;
  let alreadySent = 0;
  for (const row of rows) {
    const daysLeft = daysUntil(new Date(row.validTill as Date), today);
    const due = thresholdFor(daysLeft);
    if (!due) continue;

    const recipients = Array.from(new Set([...managers, ...(row.project ? projectManagers.get(String(row.project)) || [] : [])]));
    if (recipients.length === 0) {
      logger.warn('Compliance alert has no recipients; nobody holds compliance.manage', { key: row.key });
      continue;
    }

    // Claim the alert first so a crash or a second instance cannot send it twice.
    try {
      await ComplianceAlert.create({ key: row.key, threshold: due.threshold, validTill: row.validTill, sentAt: new Date() });
    } catch (error: any) {
      if (error?.code === 11000) {
        alreadySent += 1;
        continue;
      }
      throw error;
    }

    const content = describe(row, daysLeft, row.source === 'tender' ? tenderNumbers.get(String(row.tender)) : undefined);
    const result = await notify({
      userIds: recipients,
      ...content,
      category: 'compliance',
      priority: due.priority,
      metadata: { complianceKey: row.key, threshold: due.threshold }
    });
    await ComplianceAlert.updateOne(
      { key: row.key, threshold: due.threshold, validTill: row.validTill },
      { $set: { recipients: result.recipients.length } }
    );
    sent += 1;
  }

  logger.info('Compliance alerts run', { candidates: rows.length, sent, alreadySent, markedExpired });
};

/** Schedules the daily compliance expiry alerts (08:30 APP_TIMEZONE, once across instances). */
export const startComplianceJobs = (): void => {
  cron.schedule('30 8 * * *', exclusive('compliance-expiry-alerts', 'day', runComplianceAlerts), cronOptions());
  logger.info('Compliance jobs scheduled: expiry alerts daily at 08:30');
};
