// Writes user actions to the server audit trail (POST /api/audit-trail/log). The server
// stamps user, IP, user agent and time; entries are read back via GET /api/audit-trail.
import api from '@/lib/api/api';

export type AuditEvent = 'CREATE' | 'UPDATE' | 'DELETE' | 'VIEW' | 'SUBMIT' | 'EXPORT';

// The audit-trail API accepts only CREATE/UPDATE/DELETE/VIEW; other events keep their name in additionalData.
const SERVER_ACTION: Record<AuditEvent, 'CREATE' | 'UPDATE' | 'DELETE' | 'VIEW'> = {
  CREATE: 'CREATE',
  UPDATE: 'UPDATE',
  DELETE: 'DELETE',
  VIEW: 'VIEW',
  SUBMIT: 'UPDATE',
  EXPORT: 'VIEW',
};

export interface AuditEntry {
  action: AuditEvent;
  resource: string;
  resourceId?: string;
  details?: Record<string, unknown>;
}

async function log(entry: AuditEntry): Promise<void> {
  try {
    await api.post('/audit-trail/log', {
      action: SERVER_ACTION[entry.action],
      module: entry.resource,
      recordId: entry.resourceId,
      newValue: entry.details ? JSON.stringify(entry.details) : undefined,
      additionalData: { event: entry.action },
    });
  } catch (error: any) {
    // The audited action already succeeded; report the failed audit write without blocking the user.
    console.error('Audit log write failed', error?.response?.status ?? error?.message);
  }
}

const auditLogger = {
  log,
  logBudgetCreated: (budgetId: string | undefined, details: Record<string, unknown>) =>
    log({ action: 'CREATE', resource: 'BUDGET', resourceId: budgetId, details }),
  logBudgetSubmitted: (budgetId: string) =>
    log({ action: 'SUBMIT', resource: 'BUDGET', resourceId: budgetId }),
  logBudgetExported: (format: string, count: number) =>
    log({ action: 'EXPORT', resource: 'BUDGET', details: { format, count } }),
};

export default auditLogger;
