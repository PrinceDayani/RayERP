import api from './api';
import {
  cleanParams, deleteJson, pagedFrom, postJson, putJson, uploadFile,
  type ListParams, type PersonRef, type ProjectRef, type StoredFile
} from './qualityAPI';

export type IncidentCategory = 'hazard' | 'near_miss' | 'injury' | 'property_damage' | 'other';
export type IncidentSeverity = 'low' | 'medium' | 'high' | 'critical';
export type IncidentStatus = 'open' | 'acknowledged' | 'investigating' | 'resolved' | 'closed';
export type IncidentClassification = 'near_miss' | 'first_aid' | 'medical_treatment' | 'lost_time' | 'fatal' | 'property_damage';
export type PermitType = 'hot_work' | 'work_at_height' | 'confined_space' | 'excavation' | 'electrical' | 'lifting';
export type PermitStatus = 'requested' | 'approved' | 'active' | 'closed' | 'cancelled';
export type AuditType = 'audit' | 'inspection';
export type AuditResponse = 'compliant' | 'non_compliant' | 'not_applicable';
export type AuditStatus = 'draft' | 'completed';
export type PpeItem = 'helmet' | 'shoes' | 'harness' | 'vest' | 'gloves' | 'goggles' | 'other';
export type ActionStatus = 'open' | 'done';

export const INCIDENT_CATEGORY_LABELS: Record<IncidentCategory, string> = {
  hazard: 'Hazard',
  near_miss: 'Near miss',
  injury: 'Injury',
  property_damage: 'Property damage',
  other: 'Other',
};

export const INCIDENT_SEVERITY_LABELS: Record<IncidentSeverity, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

export const INCIDENT_STATUS_LABELS: Record<IncidentStatus, string> = {
  open: 'Open',
  acknowledged: 'Acknowledged',
  investigating: 'Investigating',
  resolved: 'Resolved',
  closed: 'Closed',
};

export const INCIDENT_CLASSIFICATION_LABELS: Record<IncidentClassification, string> = {
  near_miss: 'Near miss',
  first_aid: 'First aid',
  medical_treatment: 'Medical treatment',
  lost_time: 'Lost time injury',
  fatal: 'Fatal',
  property_damage: 'Property damage',
};

/** Classifications that count as lost-time injuries (LTIFR) and carry lost-time days. */
export const LOST_TIME_CLASSIFICATIONS: IncidentClassification[] = ['lost_time', 'fatal'];
/** Classifications that cannot be closed without an investigation root cause. */
export const ROOT_CAUSE_CLASSIFICATIONS: IncidentClassification[] = ['medical_treatment', 'lost_time', 'fatal'];

export const PERMIT_TYPE_LABELS: Record<PermitType, string> = {
  hot_work: 'Hot work',
  work_at_height: 'Work at height',
  confined_space: 'Confined space',
  excavation: 'Excavation',
  electrical: 'Electrical',
  lifting: 'Lifting',
};

export const PERMIT_STATUS_LABELS: Record<PermitStatus, string> = {
  requested: 'Requested',
  approved: 'Approved',
  active: 'Active',
  closed: 'Closed',
  cancelled: 'Cancelled',
};

export const OPEN_PERMIT_STATUSES: PermitStatus[] = ['requested', 'approved', 'active'];

export const AUDIT_TYPE_LABELS: Record<AuditType, string> = { audit: 'Audit', inspection: 'Site inspection' };

export const AUDIT_RESPONSE_LABELS: Record<AuditResponse, string> = {
  compliant: 'Compliant',
  non_compliant: 'Non-compliant',
  not_applicable: 'Not applicable',
};

export const AUDIT_STATUS_LABELS: Record<AuditStatus, string> = { draft: 'Draft', completed: 'Completed' };

export const PPE_ITEM_LABELS: Record<PpeItem, string> = {
  helmet: 'Helmet',
  shoes: 'Safety shoes',
  harness: 'Harness',
  vest: 'Reflective vest',
  gloves: 'Gloves',
  goggles: 'Goggles',
  other: 'Other',
};

export interface EmployeeRef { _id: string; employeeId?: string; firstName: string; lastName?: string }

export const employeeName = (e?: EmployeeRef | null): string =>
  e ? `${e.firstName} ${e.lastName || ''}`.trim() : '';

// ---- Incidents ----

export interface InvestigationAction {
  _id?: string;
  description: string;
  owner: PersonRef | string;
  dueDate: string;
  status?: ActionStatus;
  completedAt?: string;
  completedBy?: PersonRef;
  note?: string;
}

export interface Investigation {
  investigator?: PersonRef;
  immediateCause?: string;
  rootCause?: string;
  findings?: string;
  actions: InvestigationAction[];
  startedAt?: string;
  completedAt?: string;
}

export interface Incident {
  _id: string;
  reportedBy: PersonRef;
  project?: ProjectRef | null;
  category: IncidentCategory;
  severity: IncidentSeverity;
  description: string;
  occurredAt: string;
  location?: { lat: number; lng: number; accuracy?: number; address?: string };
  status: IncidentStatus;
  classification?: IncidentClassification;
  lostTimeDays?: number;
  photos: StoredFile[];
  investigation?: Investigation;
  acknowledgedBy?: PersonRef;
  acknowledgedAt?: string;
  resolvedBy?: PersonRef;
  resolvedAt?: string;
  resolutionNote?: string;
  closedBy?: PersonRef;
  closedAt?: string;
  closureNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface IncidentReportInput {
  category: IncidentCategory;
  severity: IncidentSeverity;
  description: string;
  /** ISO instant, within the last 30 days. */
  occurredAt: string;
  project?: string;
}

export interface ClassificationInput {
  classification: IncidentClassification;
  lostTimeDays?: number | string;
  severity?: IncidentSeverity;
  /** '' clears the project. */
  project?: string;
}

export interface InvestigationActionInput { _id?: string; description: string; owner: string; dueDate: string }

export interface InvestigationInput {
  investigator: string;
  immediateCause: string;
  rootCause: string;
  findings: string;
  actions: InvestigationActionInput[];
  complete?: boolean;
}

export type IncidentStatusChange = 'acknowledged' | 'investigating' | 'resolved' | 'closed';

// ---- Permits ----

export interface Precaution {
  _id: string;
  item: string;
  checked: boolean;
  checkedBy?: PersonRef;
  checkedAt?: string;
}

export interface Permit {
  _id: string;
  ptwNumber: string;
  project: ProjectRef;
  type: PermitType;
  location: string;
  workDescription: string;
  validFrom: string;
  validTo: string;
  requestedBy: PersonRef;
  issuedBy?: PersonRef;
  receiver: PersonRef;
  workerCount?: number;
  /** Absent in list rows. */
  precautions?: Precaution[];
  status: PermitStatus;
  approvedAt?: string;
  approvalNote?: string;
  activatedAt?: string;
  closedBy?: PersonRef;
  closedAt?: string;
  closureNote?: string;
  cancelledBy?: PersonRef;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
}

export interface PermitInput {
  project?: string;
  type: PermitType;
  location: string;
  workDescription: string;
  /** ISO instants. */
  validFrom: string;
  validTo: string;
  receiver: string;
  workerCount?: number | string;
  precautions: string[];
}

// ---- Toolbox talks ----

export interface ToolboxAttendee { employee?: EmployeeRef | null; name: string }

export interface ToolboxTalk {
  _id: string;
  tbtNumber: string;
  project: ProjectRef;
  date: string;
  topic: string;
  location?: string;
  conductedBy: PersonRef;
  durationMinutes?: number;
  attendeeCount: number;
  /** Absent in list rows. */
  attendees?: ToolboxAttendee[];
  notes?: string;
  photos: StoredFile[];
  createdBy?: PersonRef;
  createdAt: string;
}

export interface ToolboxTalkInput {
  project?: string;
  date: string;
  topic: string;
  location: string;
  /** Defaults to the caller on a new talk. */
  conductedBy?: string;
  durationMinutes?: number | string;
  attendeeCount?: number | string;
  attendees: Array<{ employee: string } | { name: string }>;
  notes: string;
}

// ---- Audits ----

export interface AuditAction {
  description: string;
  owner: PersonRef | string;
  dueDate: string;
  status: ActionStatus;
  raisedBy?: string;
  raisedAt?: string;
  completedAt?: string;
  completedBy?: PersonRef;
  note?: string;
}

export interface AuditItem {
  _id?: string;
  category?: string;
  item: string;
  response?: AuditResponse;
  observation?: string;
  action?: AuditAction;
}

export type AuditPhoto = StoredFile & { item?: string };

export interface SafetyAudit {
  _id: string;
  auditNumber: string;
  project: ProjectRef;
  type: AuditType;
  title: string;
  auditDate: string;
  area?: string;
  auditor: PersonRef;
  /** Absent in list rows. */
  items?: AuditItem[];
  summary?: string;
  score?: number;
  status: AuditStatus;
  completedAt?: string;
  /** Absent in list rows. */
  photos?: AuditPhoto[];
  createdBy?: PersonRef;
  createdAt: string;
}

export interface AuditItemInput {
  _id?: string;
  category?: string;
  item: string;
  response?: AuditResponse | '';
  observation?: string;
}

export interface AuditInput {
  project?: string;
  type: AuditType;
  title: string;
  auditDate: string;
  area: string;
  auditor: string;
  summary: string;
  items: AuditItemInput[];
}

// ---- PPE and man-hours ----

export interface PpeIssue {
  _id: string;
  employee: EmployeeRef;
  item: PpeItem;
  itemDescription?: string;
  quantity: number;
  size?: string;
  issueDate: string;
  project?: ProjectRef | null;
  issuedBy?: PersonRef;
  remarks?: string;
  createdAt: string;
}

export interface PpeInput {
  employee: string;
  item: PpeItem;
  itemDescription: string;
  quantity: number | string;
  size: string;
  issueDate: string;
  /** '' for none. */
  project: string;
  remarks: string;
}

export interface ManHoursEntry {
  _id: string;
  project: ProjectRef;
  month: string;
  manHours: number;
  averageWorkers?: number | null;
  notes?: string | null;
  updatedBy?: PersonRef;
  updatedAt: string;
}

export interface ManHoursInput {
  project: string;
  month: string;
  manHours: number | string;
  averageWorkers?: number | string;
  notes?: string;
}

// ---- Report ----

export interface SafetyTally {
  incidents: number;
  lti: number;
  lostTimeDays: number;
  manHours: number;
  byClassification: Record<string, number>;
  ltifr: number | null;
}

export interface SafetySummary {
  from: string;
  to: string;
  months: string[];
  overall: SafetyTally;
  byMonth: Array<SafetyTally & { month: string }>;
  byProject: Array<SafetyTally & { project: string | null; name: string; months: Record<string, number> }>;
  openPermits: {
    requested: number;
    approved: number;
    active: number;
    expired: number;
    total: number;
    byProject: Array<{ project: string; name: string; requested: number; approved: number; active: number; expired: number; total: number }>;
    expiredList: Array<{ _id: string; ptwNumber: string; type: PermitType; location: string; status: PermitStatus; validTo: string; project?: ProjectRef }>;
  };
}

const BASE = '/safety';

export const safetyAPI = {
  // Pickers
  projects: (q = '') =>
    api.get(`${BASE}/lookups/projects`, { params: cleanParams({ q, limit: 50 }) }).then(r => r.data.data as ProjectRef[]),
  people: (projectId: string) =>
    api.get(`${BASE}/lookups/projects/${projectId}/people`).then(r => r.data.data as PersonRef[]),
  employees: (q = '') =>
    api.get(`${BASE}/lookups/employees`, { params: cleanParams({ q, limit: 50 }) }).then(r => r.data.data as EmployeeRef[]),

  // Incidents
  incidents: (params: ListParams) =>
    api.get(`${BASE}/incidents`, { params: cleanParams(params) }).then(r => pagedFrom<Incident>(r)),
  incident: (id: string) => api.get(`${BASE}/incidents/${id}`).then(r => r.data.data as Incident),
  reportIncident: (input: IncidentReportInput) => postJson<Incident>(`${BASE}/incidents`, input),
  classifyIncident: (id: string, input: ClassificationInput) => putJson<Incident>(`${BASE}/incidents/${id}/classification`, input),
  saveInvestigation: (id: string, input: Partial<InvestigationInput>) =>
    putJson<Incident>(`${BASE}/incidents/${id}/investigation`, input),
  updateInvestigationAction: (id: string, actionId: string, status: ActionStatus, note?: string) =>
    putJson<Incident>(`${BASE}/incidents/${id}/actions/${actionId}`, { status, note }),
  setIncidentStatus: (id: string, status: IncidentStatusChange, note?: string) =>
    postJson<Incident>(`${BASE}/incidents/${id}/status`, { status, note }),
  uploadIncidentPhoto: (id: string, file: File, caption?: string) =>
    uploadFile<Incident>(`${BASE}/incidents/${id}/photos`, file, { caption }),
  incidentPhotoUrl: (id: string, photoId: string) => `${BASE}/incidents/${id}/photos/${photoId}`,

  // Permits to work
  permits: (params: ListParams) => api.get(`${BASE}/permits`, { params: cleanParams(params) }).then(r => pagedFrom<Permit>(r)),
  permit: (id: string) => api.get(`${BASE}/permits/${id}`).then(r => r.data.data as Permit),
  requestPermit: (input: PermitInput) => postJson<Permit>(`${BASE}/permits`, input),
  updatePermit: (id: string, input: Partial<PermitInput>) => putJson<Permit>(`${BASE}/permits/${id}`, input),
  approvePermit: (id: string, note: string) => postJson<Permit>(`${BASE}/permits/${id}/approve`, { note }),
  checkPrecautions: (id: string, items: Array<{ _id: string; checked: boolean }>) =>
    putJson<Permit>(`${BASE}/permits/${id}/precautions`, { items }),
  activatePermit: (id: string) => postJson<Permit>(`${BASE}/permits/${id}/activate`),
  closePermit: (id: string, note: string) => postJson<Permit>(`${BASE}/permits/${id}/close`, { note }),
  cancelPermit: (id: string, reason: string) => postJson<Permit>(`${BASE}/permits/${id}/cancel`, { reason }),

  // Toolbox talks
  toolboxTalks: (params: ListParams) =>
    api.get(`${BASE}/toolbox-talks`, { params: cleanParams(params) }).then(r => pagedFrom<ToolboxTalk>(r)),
  toolboxTalk: (id: string) => api.get(`${BASE}/toolbox-talks/${id}`).then(r => r.data.data as ToolboxTalk),
  createToolboxTalk: (input: ToolboxTalkInput) => postJson<ToolboxTalk>(`${BASE}/toolbox-talks`, input),
  updateToolboxTalk: (id: string, input: Partial<ToolboxTalkInput>) => putJson<ToolboxTalk>(`${BASE}/toolbox-talks/${id}`, input),
  uploadToolboxTalkPhoto: (id: string, file: File, caption?: string) =>
    uploadFile<ToolboxTalk>(`${BASE}/toolbox-talks/${id}/photos`, file, { caption }),
  toolboxTalkPhotoUrl: (id: string, photoId: string) => `${BASE}/toolbox-talks/${id}/photos/${photoId}`,

  // Audits and inspections
  audits: (params: ListParams) => api.get(`${BASE}/audits`, { params: cleanParams(params) }).then(r => pagedFrom<SafetyAudit>(r)),
  audit: (id: string) => api.get(`${BASE}/audits/${id}`).then(r => r.data.data as SafetyAudit),
  createAudit: (input: AuditInput) => postJson<SafetyAudit>(`${BASE}/audits`, input),
  updateAudit: (id: string, input: Partial<AuditInput>) => putJson<SafetyAudit>(`${BASE}/audits/${id}`, input),
  completeAudit: (id: string) => postJson<SafetyAudit>(`${BASE}/audits/${id}/complete`),
  raiseAuditAction: (id: string, itemId: string, input: { description: string; owner: string; dueDate: string }) =>
    postJson<SafetyAudit>(`${BASE}/audits/${id}/items/${itemId}/action`, input),
  updateAuditAction: (id: string, itemId: string, status: ActionStatus, note?: string) =>
    putJson<SafetyAudit>(`${BASE}/audits/${id}/items/${itemId}/action`, { status, note }),
  uploadAuditPhoto: (id: string, file: File, item?: string, caption?: string) =>
    uploadFile<SafetyAudit>(`${BASE}/audits/${id}/photos`, file, { item, caption }),
  auditPhotoUrl: (id: string, photoId: string) => `${BASE}/audits/${id}/photos/${photoId}`,

  // PPE issue register
  ppeIssues: (params: ListParams) => api.get(`${BASE}/ppe`, { params: cleanParams(params) }).then(r => pagedFrom<PpeIssue>(r)),
  createPpeIssue: (input: PpeInput) => postJson<PpeIssue>(`${BASE}/ppe`, input),
  updatePpeIssue: (id: string, input: Partial<PpeInput>) => putJson<PpeIssue>(`${BASE}/ppe/${id}`, input),

  // Man-hours register
  manHours: (params: ListParams) =>
    api.get(`${BASE}/man-hours`, { params: cleanParams(params) }).then(r => pagedFrom<ManHoursEntry>(r)),
  saveManHours: (input: ManHoursInput) => putJson<ManHoursEntry>(`${BASE}/man-hours`, input),
  deleteManHours: (id: string) => deleteJson(`${BASE}/man-hours/${id}`),

  // Reports
  summary: (params: ListParams) =>
    api.get(`${BASE}/reports/summary`, { params: cleanParams(params) }).then(r => r.data.data as SafetySummary),
};
