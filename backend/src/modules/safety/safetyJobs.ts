import WorkPermit, { OPEN_PERMIT_STATUSES } from './permits/WorkPermit';
import SafetyAudit from './audits/SafetyAudit';
import SafetyIncident from '../../models/SafetyIncident';
import { startOfZonedDay } from '../../utils/timezoneHelper';
import { logger } from '../../utils/logger';
import { notify, projectRecipients } from '../quality/shared/notify';

const MANAGE = 'safety.manage';
const MAX_RECORDS = 5000;

const count = (map: Map<string, number>, id: unknown) => map.set(String(id), (map.get(String(id)) ?? 0) + 1);

/**
 * Permits still requested, approved or active after their validity ended: one summary to each
 * party (requester, receiver, issuer) and each safety manager of the project, then the permits are
 * stamped expiryFlaggedAt. A permit is flagged at most once per day, so a re-run is a no-op.
 */
export const flagExpiredPermits = async () => {
  const now = new Date();
  const permits = await WorkPermit.find({
    status: { $in: OPEN_PERMIT_STATUSES },
    validTo: { $lt: now },
    expiryFlaggedAt: { $not: { $gte: startOfZonedDay(now) } }
  })
    .select('project requestedBy receiver issuedBy')
    .limit(MAX_RECORDS)
    .lean();
  if (!permits.length) return;
  const managersFor = await projectRecipients([MANAGE], MANAGE);
  const perUser = new Map<string, number>();
  for (const permit of permits) {
    const parties = [permit.requestedBy, permit.receiver, permit.issuedBy].filter(Boolean).map(String);
    new Set([...managersFor(permit.project), ...parties]).forEach(id => count(perUser, id));
  }
  for (const [userId, total] of perUser) {
    await notify([userId], {
      type: 'warning',
      priority: 'high',
      title: 'Permits open past validity',
      message: `${total} permit(s) to work are still open after their validity ended. Close or cancel them.`,
      actionUrl: '/dashboard/safety/permits?expired=true',
      metadata: { kind: 'permits-expired', count: total }
    });
  }
  await WorkPermit.updateMany({ _id: { $in: permits.map(p => p._id) } }, { $set: { expiryFlaggedAt: now } });
  logger.info('Expired permits flagged', { permits: permits.length, users: perUser.size });
};

/** Incident investigation actions and audit corrective actions past their due date: a summary to each owner. */
export const remindOverdueSafetyActions = async () => {
  const today = startOfZonedDay();
  const [incidents, audits] = await Promise.all([
    SafetyIncident.find({
      status: { $ne: 'closed' },
      'investigation.actions': { $elemMatch: { status: 'open', dueDate: { $lt: today } } }
    })
      .select('investigation.actions.owner investigation.actions.status investigation.actions.dueDate')
      .limit(MAX_RECORDS)
      .lean(),
    SafetyAudit.find({ items: { $elemMatch: { 'action.status': 'open', 'action.dueDate': { $lt: today } } } })
      .select('items.action.owner items.action.status items.action.dueDate')
      .limit(MAX_RECORDS)
      .lean()
  ]);
  const investigationOwners = new Map<string, number>();
  const auditOwners = new Map<string, number>();
  incidents.forEach(incident =>
    (incident.investigation?.actions || [])
      .filter(a => a.status === 'open' && a.dueDate < today)
      .forEach(a => count(investigationOwners, a.owner))
  );
  audits.forEach(audit =>
    audit.items.forEach(item => {
      if (item.action?.status === 'open' && item.action.dueDate < today) count(auditOwners, item.action.owner);
    })
  );
  for (const [userId, total] of investigationOwners) {
    await notify([userId], {
      type: 'warning',
      priority: 'high',
      title: 'Overdue incident actions',
      message: `${total} incident investigation action(s) assigned to you are past their due date.`,
      actionUrl: '/dashboard/safety/incidents?mine=actions&overdue=true',
      metadata: { kind: 'incident-actions-overdue', count: total }
    });
  }
  for (const [userId, total] of auditOwners) {
    await notify([userId], {
      type: 'warning',
      priority: 'high',
      title: 'Overdue safety corrective actions',
      message: `${total} safety audit corrective action(s) assigned to you are past their due date.`,
      actionUrl: '/dashboard/safety/audits?mine=actions&overdue=true',
      metadata: { kind: 'audit-actions-overdue', count: total }
    });
  }
  logger.info('Safety action reminders sent', { investigationOwners: investigationOwners.size, auditOwners: auditOwners.size });
};
