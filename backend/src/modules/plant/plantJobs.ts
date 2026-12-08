import cron from 'node-cron';
import { Types } from 'mongoose';
import User from '../../models/User';
import { Role } from '../../models/Role';
import Employee from '../hr/employees/Employee';
import Department from '../hr/departments/Department';
import PlantAlert from './PlantAlert';
import Equipment from './Equipment';
import EquipmentDeployment from './EquipmentDeployment';
import { computeDueServices, computeExpiringDocuments } from './maintenanceService';
import { PLANT_PERMISSIONS, syncDeploymentStatus, today } from './plantHelpers';
import { cronOptions, exclusive } from '../../utils/jobLock';
import { logger } from '../../utils/logger';

const SERVICE_HORIZON_DAYS = 7;
const DOCUMENT_HORIZON_DAYS = 30;
// Above this many new reminders in one run, each recipient gets one summary instead.
const DIGEST_THRESHOLD = 10;

const DOCUMENT_LABELS: Record<string, string> = { insurance: 'Insurance', fitness: 'Fitness certificate', puc: 'PUC certificate', permit: 'Permit' };

interface Reminder {
  key: string;
  kind: 'service' | 'document';
  equipmentId: string;
  due: string;
  title: string;
  message: string;
  urgent: boolean;
}

/**
 * Active users holding equipment.manage through their role (or Root / a wildcard role) or through
 * an active department they belong to: the same sources as getEffectivePermissions.
 */
const resolveRecipients = async (): Promise<string[]> => {
  const wanted = [PLANT_PERMISSIONS.MANAGE, '*'];
  const [roles, departments] = await Promise.all([
    Role.find({ isActive: { $ne: false }, $or: [{ permissions: { $in: wanted } }, { name: /^root$/i }] }).select('_id').lean(),
    Department.find({ status: 'active', permissions: { $in: wanted } }).select('name').lean()
  ]);
  const names = departments.map(d => d.name);
  const members = names.length
    ? await Employee.find({ $or: [{ department: { $in: names } }, { departments: { $in: names } }] }).select('user').lean()
    : [];
  const users = await User.find({
    status: 'active',
    $or: [{ role: { $in: roles.map(r => r._id) } }, { _id: { $in: members.map(m => m.user).filter(Boolean) } }]
  })
    .select('_id')
    .lean();
  return users.map(u => String(u._id));
};

const collectReminders = async (): Promise<Reminder[]> => {
  const [services, documents] = await Promise.all([
    computeDueServices(SERVICE_HORIZON_DAYS),
    computeExpiringDocuments(DOCUMENT_HORIZON_DAYS)
  ]);
  const reminders: Reminder[] = services.map(s => {
    const due = s.basis === 'days' ? String(s.nextDueOn) : `${s.nextDueMeter}${s.equipment.meterType === 'km' ? 'km' : 'h'}`;
    const when = s.basis === 'days'
      ? (s.state === 'overdue' ? `was due on ${s.nextDueOn}` : `is due on ${s.nextDueOn}`)
      : (s.state === 'overdue'
        ? `was due at ${due} (meter now ${s.currentMeter})`
        : `is due at ${due}, expected around ${s.projectedDueOn}`);
    return {
      key: `service:${s.planId}:${due}`,
      kind: 'service',
      equipmentId: s.equipment._id,
      due,
      title: s.state === 'overdue' ? 'Service overdue' : 'Service due',
      message: `${s.equipment.code} ${s.equipment.name}: ${s.title} ${when}`,
      urgent: s.state === 'overdue'
    };
  });
  documents.forEach(d => {
    const label = DOCUMENT_LABELS[d.type] || d.type;
    reminders.push({
      key: `document:${d.equipment._id}:${d.type}:${d.expiresOn}`,
      kind: 'document',
      equipmentId: d.equipment._id,
      due: d.expiresOn,
      title: d.daysLeft < 0 ? `${label} expired` : `${label} expiring`,
      message: `${d.equipment.code} ${d.equipment.name}: ${label}${d.number ? ` ${d.number}` : ''} ${d.daysLeft < 0 ? 'expired' : 'expires'} on ${d.expiresOn}`,
      urgent: d.daysLeft < 0
    });
  });
  return reminders;
};

/**
 * Raises in-app notifications for services due within 7 days or overdue and for documents
 * expiring within 30 days or expired. Each item is notified once per due date: the reminder is
 * claimed in PlantAlert before sending, so reruns and other instances skip it.
 */
export const runPlantAlerts = async (): Promise<void> => {
  const reminders = await collectReminders();
  if (reminders.length === 0) return;
  const already = new Set((await PlantAlert.find({ key: { $in: reminders.map(r => r.key) } }).distinct('key')).map(String));
  const fresh = reminders.filter(r => !already.has(r.key));
  if (fresh.length === 0) return;

  const recipients = await resolveRecipients();
  if (recipients.length === 0) {
    // Left unclaimed so the reminders go out once someone holds the permission
    logger.warn('Plant alerts: no active user holds equipment.manage; reminders not sent', { pending: fresh.length });
    return;
  }

  const claimed: Reminder[] = [];
  for (const reminder of fresh) {
    try {
      await PlantAlert.create({
        key: reminder.key,
        kind: reminder.kind,
        equipment: new Types.ObjectId(reminder.equipmentId),
        due: reminder.due,
        recipients: recipients.length
      });
      claimed.push(reminder);
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
    }
  }
  if (claimed.length === 0) return;

  const { NotificationEmitter } = await import('../../utils/notificationEmitter');
  if (claimed.length > DIGEST_THRESHOLD) {
    const services = claimed.filter(r => r.kind === 'service').length;
    const documents = claimed.length - services;
    const urgent = claimed.some(r => r.urgent);
    await Promise.all(recipients.map(userId => NotificationEmitter.sendToUser(userId, {
      type: 'warning',
      title: 'Plant reminders',
      message: `${services} service(s) due or overdue and ${documents} document(s) expiring or expired`,
      priority: urgent ? 'high' : 'medium',
      actionUrl: '/dashboard/plant/maintenance',
      metadata: { module: 'plant', reminders: claimed.length }
    })));
  } else {
    for (const reminder of claimed) {
      await Promise.all(recipients.map(userId => NotificationEmitter.sendToUser(userId, {
        type: 'warning',
        title: reminder.title,
        message: reminder.message,
        priority: reminder.urgent ? 'high' : 'medium',
        actionUrl: `/dashboard/plant/equipment/${reminder.equipmentId}`,
        metadata: { module: 'plant', kind: reminder.kind, equipmentId: reminder.equipmentId, due: reminder.due }
      })));
    }
  }
  logger.info('Plant alerts sent', { reminders: claimed.length, recipients: recipients.length });
};

/**
 * Deploy and release set a machine's status, but a deployment planned ahead starts, and a planned
 * end date passes, without anyone acting. Once a day, machines marked deployed and machines with a
 * deployment covering today are brought in line; unchanged machines are not written.
 */
export const runDeploymentStatusSync = async (): Promise<void> => {
  const day = today();
  const [covered, deployed] = await Promise.all([
    EquipmentDeployment.distinct('equipment', { fromDate: { $lte: day }, $or: [{ toDate: null }, { toDate: { $gte: day } }] }),
    Equipment.distinct('_id', { status: 'deployed' })
  ]);
  const ids = Array.from(new Set([...covered, ...deployed].map(String)));
  for (const id of ids) await syncDeploymentStatus(id);
  logger.info('Plant deployment status synced', { machines: ids.length });
};

/**
 * Schedules the plant module's jobs in APP_TIMEZONE: the deployment status sync at 00:10 and the
 * service and document reminder at 07:30.
 */
export const startPlantJobs = (): void => {
  cron.schedule('10 0 * * *', exclusive('plant-deployment-status', 'day', runDeploymentStatusSync), cronOptions());
  cron.schedule('30 7 * * *', exclusive('plant-alerts', 'day', runPlantAlerts), cronOptions());
  logger.info('Plant jobs scheduled', { timezone: process.env.APP_TIMEZONE || 'Asia/Kolkata' });
};
