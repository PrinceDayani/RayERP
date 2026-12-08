import api from './api';
import { withCsrf } from './csrf';

// ---- Shared by the quality and safety screens ----

/** Business timezone: the backend stores calendar days as midnight here. */
export const APP_TIMEZONE = 'Asia/Kolkata';

export interface PersonRef { _id: string; name: string; email?: string }
export interface ProjectRef { _id: string; name: string; status?: string }
export interface Pagination { page: number; limit: number; total: number; pages: number }
export interface Paged<T> { rows: T[]; pagination: Pagination }

export interface StoredFile {
  _id: string;
  mimeType: string;
  size: number;
  originalName?: string;
  caption?: string;
  uploadedBy?: PersonRef | string;
  uploadedAt: string;
}

export interface PickerOption { id: string; label: string; detail?: string }

export const formatDay = (iso?: string | null): string =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: APP_TIMEZONE })
    : '—';

export const formatDateTime = (iso?: string | null): string =>
  iso
    ? new Date(iso).toLocaleString('en-IN', {
        day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: APP_TIMEZONE,
      })
    : '—';

/** "2026-12-31" for a date input, read in the business timezone. */
export const dayInput = (iso?: string | null): string =>
  iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE }) : '';

/** Today as "2026-12-31" in the business timezone. */
export const todayInput = (): string => new Date().toLocaleDateString('en-CA', { timeZone: APP_TIMEZONE });

/** "2026-12-31T09:30" for a datetime-local input, in the browser's own zone. */
export const dateTimeInput = (iso?: string | null): string => {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** A datetime-local value as an ISO instant, or '' when empty. */
export const toIso = (local: string): string => (local ? new Date(local).toISOString() : '');

export const errorMessage = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export const personName = (p?: PersonRef | string | null): string => (p && typeof p === 'object' ? p.name : '');

export const humanize = (value?: string | null): string =>
  value ? value.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase()) : '';

export const pagedFrom = <T>(r: { data: { data: T[]; pagination: Pagination } }): Paged<T> => ({
  rows: r.data.data,
  pagination: r.data.pagination,
});

/** Drops empty values so they are not sent as filters. */
export const cleanParams = (params: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== 'all'));

export const postJson = <T>(url: string, body?: unknown) =>
  withCsrf(headers => api.post(url, body ?? {}, { headers })).then(r => r.data.data as T);

export const putJson = <T>(url: string, body?: unknown) =>
  withCsrf(headers => api.put(url, body ?? {}, { headers })).then(r => r.data.data as T);

export const deleteJson = (url: string) => withCsrf(headers => api.delete(url, { headers }));

/** Uploads one file (form field 'file') with optional extra form fields. */
export const uploadFile = <T>(url: string, file: File, fields: Record<string, string | undefined> = {}) => {
  const form = new FormData();
  form.append('file', file);
  Object.entries(fields).forEach(([key, value]) => {
    if (value) form.append(key, value);
  });
  return withCsrf(headers =>
    api.post(url, form, { headers: { ...headers, 'Content-Type': 'multipart/form-data' }, timeout: 60000 })
  ).then(r => r.data.data as T);
};

/** Fetches a protected file as an object URL; the caller revokes it. */
export const fetchObjectUrl = async (url: string): Promise<string> => {
  const response = await api.get(url, { responseType: 'blob', timeout: 60000 });
  return URL.createObjectURL(response.data as Blob);
};

/** Downloads a protected file and saves it under [fileName]. */
export const downloadProtected = async (url: string, fileName: string) => {
  const objectUrl = await fetchObjectUrl(url);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
};

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp';
export const REPORT_ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';

// ---- Quality ----

export type InspectionType = 'hold' | 'witness' | 'review';
export type ItpStatus = 'draft' | 'active' | 'archived';
export type InspectionStatus = 'requested' | 'inspected' | 'signed_off' | 'cancelled';
export type InspectionResult = 'approved' | 'approved_with_comments' | 'rejected';
export type TestKind =
  | 'concrete_cube' | 'slump' | 'soil_compaction' | 'steel_tensile' | 'aggregate_gradation' | 'bitumen_content' | 'other';
export type TestResult = 'pending' | 'pass' | 'fail';
export type NcrSource = 'inspection' | 'test' | 'audit' | 'observation';
export type NcrSeverity = 'minor' | 'major' | 'critical';
export type NcrStatus = 'open' | 'action_taken' | 'verified' | 'closed';
export type NcrActionType = 'corrective' | 'preventive';

export const INSPECTION_TYPE_LABELS: Record<InspectionType, string> = {
  hold: 'Hold point',
  witness: 'Witness point',
  review: 'Review',
};

export const ITP_STATUS_LABELS: Record<ItpStatus, string> = { draft: 'Draft', active: 'Active', archived: 'Archived' };

export const INSPECTION_STATUS_LABELS: Record<InspectionStatus, string> = {
  requested: 'Requested',
  inspected: 'Inspected',
  signed_off: 'Signed off',
  cancelled: 'Cancelled',
};

export const INSPECTION_RESULT_LABELS: Record<InspectionResult, string> = {
  approved: 'Approved',
  approved_with_comments: 'Approved with comments',
  rejected: 'Rejected',
};

export const TEST_KIND_LABELS: Record<TestKind, string> = {
  concrete_cube: 'Concrete cube strength',
  slump: 'Slump',
  soil_compaction: 'Soil compaction',
  steel_tensile: 'Steel tensile',
  aggregate_gradation: 'Aggregate gradation',
  bitumen_content: 'Bitumen content',
  other: 'Other',
};

export const TEST_RESULT_LABELS: Record<TestResult, string> = { pending: 'Pending', pass: 'Pass', fail: 'Fail' };

export const NCR_SOURCE_LABELS: Record<NcrSource, string> = {
  inspection: 'Inspection',
  test: 'Material test',
  audit: 'Audit',
  observation: 'Observation',
};

export const NCR_SEVERITY_LABELS: Record<NcrSeverity, string> = { minor: 'Minor', major: 'Major', critical: 'Critical' };

export const NCR_STATUS_LABELS: Record<NcrStatus, string> = {
  open: 'Open',
  action_taken: 'Action taken',
  verified: 'Verified',
  closed: 'Closed',
};

export const NCR_ACTION_TYPE_LABELS: Record<NcrActionType, string> = { corrective: 'Corrective', preventive: 'Preventive' };

export interface ItpCheckpoint {
  _id?: string;
  sequence?: number;
  name: string;
  acceptanceCriteria: string;
  inspectionType: InspectionType;
  responsibleParty: string;
  reference?: string;
}

export interface BoqLink { boq: string; itemId: string; itemCode: string; description: string }
export interface BoqItemOption { boq: string; itemId: string; itemCode: string; description: string; unit?: string }

export interface CheckpointCounts { total: number; pending: number; approved: number; rejected: number }

export interface Itp {
  _id: string;
  itpNumber: string;
  project: ProjectRef;
  title: string;
  activity: string;
  boqItem?: BoqLink;
  specification?: string;
  checkpoints: ItpCheckpoint[];
  status: ItpStatus;
  createdBy?: PersonRef;
  updatedBy?: PersonRef;
  createdAt: string;
  updatedAt: string;
  /** Inspection counts by checkpoint id (detail view only). */
  inspections?: Record<string, CheckpointCounts>;
}

export interface ItpInput {
  project?: string;
  title: string;
  activity: string;
  specification: string;
  status: ItpStatus;
  boqItem: { boq: string; itemId: string } | null;
  checkpoints: ItpCheckpoint[];
}

export interface Inspection {
  _id: string;
  rfiNumber: string;
  project: ProjectRef;
  itp: { _id: string; itpNumber: string; title: string; activity?: string };
  checkpointId: string;
  checkpoint: { name: string; acceptanceCriteria: string; inspectionType: InspectionType };
  location: string;
  chainage?: string;
  requestedFor: string;
  requestedBy: PersonRef;
  inspector?: PersonRef;
  notes?: string;
  status: InspectionStatus;
  result?: InspectionResult;
  comments?: string;
  inspectedAt?: string;
  inspectedBy?: PersonRef;
  signedOffBy?: PersonRef;
  signedOffAt?: string;
  cancelledBy?: PersonRef;
  cancelledAt?: string;
  cancelReason?: string;
  photos: StoredFile[];
  ncr?: { _id: string; ncrNumber: string; status: NcrStatus };
  createdAt: string;
}

export interface InspectionInput {
  itp: string;
  checkpointId: string;
  location: string;
  chainage: string;
  requestedFor: string;
  inspector: string;
  notes: string;
}

export interface TestRow {
  _id: string;
  label: string;
  ageDays?: number;
  dueDate?: string;
  specMin?: number;
  specMax?: number;
  observed: number[];
  average?: number;
  passed?: boolean;
  testedOn?: string;
  recordedBy?: PersonRef;
  recordedAt?: string;
}

export interface MaterialTest {
  _id: string;
  testNumber: string;
  project: ProjectRef;
  kind: TestKind;
  testType?: { _id: string; name: string };
  title: string;
  sampleId: string;
  location?: string;
  unit: string;
  castDate?: string;
  sampledOn?: string;
  lab?: string;
  rows: TestRow[];
  result: TestResult;
  report?: StoredFile;
  remarks?: string;
  ncr?: { _id: string; ncrNumber: string; status: NcrStatus };
  createdBy?: PersonRef;
  createdAt: string;
}

export interface TestRowInput {
  label?: string;
  ageDays?: number | string;
  specMin?: number | string;
  specMax?: number | string;
  observed?: number[];
}

export interface MaterialTestInput {
  project: string;
  testType?: string;
  kind?: TestKind;
  title: string;
  sampleId: string;
  location?: string;
  unit?: string;
  castDate?: string;
  sampledOn?: string;
  lab?: string;
  specMin?: number | string;
  specMax?: number | string;
  rows?: TestRowInput[];
  remarks?: string;
}

export interface TestType {
  _id: string;
  name: string;
  kind: TestKind;
  unit: string;
  specMin?: number;
  specMax?: number;
  ageDays: number[];
  standard?: string;
  active: boolean;
}

export interface TestTypeInput {
  name: string;
  kind: TestKind;
  unit: string;
  specMin: number | string | null;
  specMax: number | string | null;
  ageDays: number[];
  standard: string;
  active?: boolean;
}

export interface NcrAction {
  _id?: string;
  type: NcrActionType;
  description: string;
  owner: PersonRef | string;
  dueDate: string;
  status?: 'open' | 'done';
  completedAt?: string;
  completedBy?: PersonRef;
  note?: string;
}

export interface Ncr {
  _id: string;
  ncrNumber: string;
  project: ProjectRef;
  source: NcrSource;
  sourceId?: string;
  title: string;
  description: string;
  location?: string;
  severity: NcrSeverity;
  rootCause?: string;
  actions: NcrAction[];
  photos: StoredFile[];
  status: NcrStatus;
  raisedBy: PersonRef;
  actionTakenAt?: string;
  verifiedBy?: PersonRef;
  verifiedAt?: string;
  closedBy?: PersonRef;
  closedAt?: string;
  closureNote?: string;
  createdAt: string;
}

export interface NcrActionInput { _id?: string; type: NcrActionType; description: string; owner: string; dueDate: string }

export interface NcrInput {
  project?: string;
  source?: 'observation' | 'audit';
  title: string;
  description: string;
  location: string;
  severity: NcrSeverity;
  rootCause: string;
  actions: NcrActionInput[];
}

export interface QualitySummary {
  inspectionPassRate: {
    overall: { total: number; passed: number; rate: number | null };
    byProject: Array<{
      project: string; name: string; total: number; approved: number; approvedWithComments: number; rejected: number; rate: number | null;
    }>;
  };
  openNcrsByAge: {
    total: number;
    buckets: Array<{ label: string; total: number; minor: number; major: number; critical: number }>;
    byProject: Array<{ project: string; name: string; open: number; oldestDays: number }>;
  };
  testFailureRate: {
    overall: { total: number; failed: number; rate: number | null };
    byKind: Array<{ kind: TestKind; total: number; failed: number; rate: number | null }>;
    byProject: Array<{ project: string; name: string; total: number; failed: number; rate: number | null }>;
  };
}

export type ListParams = Record<string, string | number | undefined>;

const BASE = '/quality';

export const qualityAPI = {
  // Pickers
  projects: (q = '') =>
    api.get(`${BASE}/lookups/projects`, { params: cleanParams({ q, limit: 50 }) }).then(r => r.data.data as ProjectRef[]),
  people: (projectId: string) =>
    api.get(`${BASE}/lookups/projects/${projectId}/people`).then(r => r.data.data as PersonRef[]),
  boqItems: (projectId: string, q = '') =>
    api.get(`${BASE}/lookups/projects/${projectId}/boq-items`, { params: cleanParams({ q, limit: 50 }) })
      .then(r => r.data.data as BoqItemOption[]),

  // Test types
  testTypes: (all = false) =>
    api.get(`${BASE}/test-types`, { params: all ? { active: 'all' } : {} }).then(r => r.data.data as TestType[]),
  createTestType: (input: TestTypeInput) => postJson<TestType>(`${BASE}/test-types`, input),
  updateTestType: (id: string, input: Partial<TestTypeInput>) => putJson<TestType>(`${BASE}/test-types/${id}`, input),

  // ITPs
  itps: (params: ListParams) => api.get(`${BASE}/itps`, { params: cleanParams(params) }).then(r => pagedFrom<Itp>(r)),
  itp: (id: string) => api.get(`${BASE}/itps/${id}`).then(r => r.data.data as Itp),
  createItp: (input: ItpInput) => postJson<Itp>(`${BASE}/itps`, input),
  updateItp: (id: string, input: Partial<ItpInput>) => putJson<Itp>(`${BASE}/itps/${id}`, input),

  // Inspection requests
  inspections: (params: ListParams) =>
    api.get(`${BASE}/inspections`, { params: cleanParams(params) }).then(r => pagedFrom<Inspection>(r)),
  inspection: (id: string) => api.get(`${BASE}/inspections/${id}`).then(r => r.data.data as Inspection),
  createInspection: (input: InspectionInput) => postJson<Inspection>(`${BASE}/inspections`, input),
  recordInspection: (id: string, result: InspectionResult, comments: string) =>
    postJson<Inspection>(`${BASE}/inspections/${id}/result`, { result, comments }),
  signOffInspection: (id: string) => postJson<Inspection>(`${BASE}/inspections/${id}/sign-off`),
  cancelInspection: (id: string, reason: string) => postJson<Inspection>(`${BASE}/inspections/${id}/cancel`, { reason }),
  uploadInspectionPhoto: (id: string, file: File, caption?: string) =>
    uploadFile<Inspection>(`${BASE}/inspections/${id}/photos`, file, { caption }),
  inspectionPhotoUrl: (id: string, photoId: string) => `${BASE}/inspections/${id}/photos/${photoId}`,
  raiseNcrFromInspection: (id: string, severity: NcrSeverity) =>
    postJson<{ _id: string; ncrNumber: string }>(`${BASE}/inspections/${id}/ncr`, { severity }),

  // Material tests
  tests: (params: ListParams) => api.get(`${BASE}/tests`, { params: cleanParams(params) }).then(r => pagedFrom<MaterialTest>(r)),
  test: (id: string) => api.get(`${BASE}/tests/${id}`).then(r => r.data.data as MaterialTest),
  createTest: (input: MaterialTestInput) => postJson<MaterialTest>(`${BASE}/tests`, input),
  recordTestRow: (id: string, rowId: string, observed: number[], testedOn: string, lab?: string) =>
    putJson<MaterialTest>(`${BASE}/tests/${id}/rows/${rowId}`, { observed, testedOn, ...(lab !== undefined ? { lab } : {}) }),
  uploadTestReport: (id: string, file: File) => uploadFile<MaterialTest>(`${BASE}/tests/${id}/report`, file),
  testReportUrl: (id: string) => `${BASE}/tests/${id}/report`,
  raiseNcrFromTest: (id: string, severity: NcrSeverity) =>
    postJson<{ _id: string; ncrNumber: string }>(`${BASE}/tests/${id}/ncr`, { severity }),

  // NCRs
  ncrs: (params: ListParams) => api.get(`${BASE}/ncrs`, { params: cleanParams(params) }).then(r => pagedFrom<Ncr>(r)),
  ncr: (id: string) => api.get(`${BASE}/ncrs/${id}`).then(r => r.data.data as Ncr),
  createNcr: (input: NcrInput) => postJson<Ncr>(`${BASE}/ncrs`, input),
  updateNcr: (id: string, input: Partial<NcrInput>) => putJson<Ncr>(`${BASE}/ncrs/${id}`, input),
  updateNcrAction: (id: string, actionId: string, status: 'open' | 'done', note?: string) =>
    putJson<Ncr>(`${BASE}/ncrs/${id}/actions/${actionId}`, { status, note }),
  setNcrStatus: (id: string, status: 'open' | 'action_taken' | 'verified') => postJson<Ncr>(`${BASE}/ncrs/${id}/status`, { status }),
  closeNcr: (id: string, note: string) => postJson<Ncr>(`${BASE}/ncrs/${id}/close`, { note }),
  uploadNcrPhoto: (id: string, file: File, caption?: string) => uploadFile<Ncr>(`${BASE}/ncrs/${id}/photos`, file, { caption }),
  ncrPhotoUrl: (id: string, photoId: string) => `${BASE}/ncrs/${id}/photos/${photoId}`,

  // Reports
  summary: (params: ListParams) =>
    api.get(`${BASE}/reports/summary`, { params: cleanParams(params) }).then(r => r.data.data as QualitySummary),
};
