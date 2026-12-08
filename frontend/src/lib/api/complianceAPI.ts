import api from './api';
import { withCsrf } from './csrf';

export type InstrumentKind = 'guarantee' | 'insurance' | 'licence';
export type InstrumentType =
  | 'bid-security' | 'performance-bg' | 'advance-bg' | 'retention-bg'
  | 'insurance-car' | 'insurance-wc' | 'insurance-vehicle' | 'insurance-other'
  | 'licence-contractor-registration' | 'licence-labour' | 'licence-gst' | 'licence-pf-esi' | 'licence-other';
export type InstrumentStatus = 'active' | 'extended' | 'released' | 'invoked' | 'expired';

export const TYPE_LABELS: Record<InstrumentType, string> = {
  'bid-security': 'Bid security / EMD',
  'performance-bg': 'Performance BG',
  'advance-bg': 'Advance BG',
  'retention-bg': 'Retention BG',
  'insurance-car': 'Insurance: CAR',
  'insurance-wc': 'Insurance: WC',
  'insurance-vehicle': 'Insurance: vehicle',
  'insurance-other': 'Insurance: other',
  'licence-contractor-registration': 'Contractor registration',
  'licence-labour': 'Labour licence',
  'licence-gst': 'GST registration',
  'licence-pf-esi': 'PF / ESI registration',
  'licence-other': 'Licence / registration: other',
};

export const KIND_LABELS: Record<InstrumentKind, string> = {
  guarantee: 'Bank guarantees',
  insurance: 'Insurance',
  licence: 'Licences & registrations',
};

export const TYPES_BY_KIND: Record<InstrumentKind, InstrumentType[]> = {
  guarantee: ['bid-security', 'performance-bg', 'advance-bg', 'retention-bg'],
  insurance: ['insurance-car', 'insurance-wc', 'insurance-vehicle', 'insurance-other'],
  licence: ['licence-contractor-registration', 'licence-labour', 'licence-gst', 'licence-pf-esi', 'licence-other'],
};

export const kindOf = (type: InstrumentType): InstrumentKind =>
  (Object.keys(TYPES_BY_KIND) as InstrumentKind[]).find(kind => TYPES_BY_KIND[kind].includes(type)) ?? 'licence';

export const STATUS_LABELS: Record<InstrumentStatus, string> = {
  active: 'Active',
  extended: 'Extended',
  released: 'Released',
  invoked: 'Invoked',
  expired: 'Expired',
};

/** Who issued it, by kind: a bank, an insurer or an authority. */
export const ISSUER_LABELS: Record<InstrumentKind, string> = {
  guarantee: 'Bank',
  insurance: 'Insurer',
  licence: 'Issuing authority',
};

export interface LinkedProject { _id: string; name: string; jobNumber?: string }
export interface LinkedTender { _id: string; tenderNumber: string; title: string }
export interface LinkedContact { _id: string; name: string; company?: string }
export interface PersonRef { _id: string; name: string; email?: string }

/** A register line: our own record, or a tender's EMD / performance guarantee (read-only). */
export interface RegisterRow {
  _id: string;
  key: string;
  source: 'register' | 'tender';
  type: InstrumentType;
  number: string;
  issuer: string;
  beneficiary?: string;
  amount?: number;
  currency: string;
  issueDate?: string;
  validTill?: string;
  claimPeriodEnd?: string;
  status: InstrumentStatus;
  effectiveStatus: InstrumentStatus;
  daysLeft: number | null;
  project: LinkedProject | null;
  tender: LinkedTender | null;
  tenderInstrument?: 'emd' | 'performanceGuarantee';
  instrumentMode?: string;
  attachmentCount: number;
  extensionCount: number;
}

export interface Attachment {
  _id: string;
  fileName: string;
  mimeType: string;
  size: number;
  label?: string;
  uploadedBy?: PersonRef;
  uploadedAt: string;
}

export interface Extension {
  _id: string;
  previousValidTill?: string;
  newValidTill: string;
  newClaimPeriodEnd?: string;
  note?: string;
  document?: string;
  recordedBy?: PersonRef;
  recordedAt: string;
}

export interface Instrument {
  _id: string;
  type: InstrumentType;
  kind: InstrumentKind;
  number: string;
  issuer: string;
  beneficiary?: string;
  description?: string;
  amount?: number;
  currency: 'INR';
  issueDate?: string;
  validTill?: string;
  claimPeriodEnd?: string;
  project?: LinkedProject;
  tender?: LinkedTender;
  contact?: LinkedContact;
  status: InstrumentStatus;
  effectiveStatus: InstrumentStatus;
  daysLeft: number | null;
  statusDate?: string;
  statusNote?: string;
  extensions: Extension[];
  attachments: Attachment[];
  createdBy?: PersonRef;
  updatedBy?: PersonRef;
  createdAt: string;
  updatedAt: string;
}

/** Fields the form sends. Empty strings clear a value. Dates are YYYY-MM-DD. */
export interface InstrumentInput {
  type: InstrumentType;
  number: string;
  issuer: string;
  beneficiary: string;
  description: string;
  amount: string;
  issueDate: string;
  validTill: string;
  claimPeriodEnd: string;
  project: string;
  tender: string;
  contact: string;
}

export interface RegisterFilters {
  kind?: InstrumentKind;
  type?: InstrumentType;
  status?: InstrumentStatus;
  source?: 'register' | 'tender';
  project?: string;
  expiringWithin?: number;
  q?: string;
  page?: number;
  limit?: number;
}

export interface Pagination { page: number; limit: number; total: number; pages: number }

export interface Summary { count: number; amount: number }

export interface ComplianceDashboard {
  exposureByBank: Array<{ bank: string; amount: number; count: number }>;
  byStatus: Partial<Record<InstrumentStatus, Summary>>;
  byType: Partial<Record<InstrumentType, Summary>>;
  expiryBuckets: Partial<Record<'expired' | 'within7' | 'within15' | 'within30' | 'within60', Summary>>;
  upcoming: RegisterRow[];
  expiredUnreleased: RegisterRow[];
}

export interface LookupItem { _id: string; label: string; detail?: string }

export type StatusChange = 'active' | 'released' | 'invoked' | 'expired';

const BASE = '/compliance';

const multipart = (fields: Record<string, string | File | undefined>) => {
  const form = new FormData();
  Object.entries(fields).forEach(([key, value]) => {
    if (value !== undefined && value !== '') form.append(key, value);
  });
  return form;
};

const upload = (url: string, form: FormData) =>
  withCsrf(headers =>
    api.post(url, form, { headers: { ...headers, 'Content-Type': 'multipart/form-data' }, timeout: 60000 })
  ).then(r => r.data.data as Instrument);

export const complianceAPI = {
  list: (filters: RegisterFilters) =>
    api.get(`${BASE}/instruments`, { params: filters }).then(r => ({
      rows: r.data.data as RegisterRow[],
      pagination: r.data.pagination as Pagination,
    })),

  get: (id: string) => api.get(`${BASE}/instruments/${id}`).then(r => r.data.data as Instrument),

  create: (input: InstrumentInput) =>
    withCsrf(headers => api.post(`${BASE}/instruments`, input, { headers })).then(r => r.data.data as Instrument),

  update: (id: string, input: Partial<InstrumentInput>) =>
    withCsrf(headers => api.put(`${BASE}/instruments/${id}`, input, { headers })).then(r => r.data.data as Instrument),

  remove: (id: string) => withCsrf(headers => api.delete(`${BASE}/instruments/${id}`, { headers })),

  setStatus: (id: string, status: StatusChange, date: string, note: string) =>
    withCsrf(headers => api.post(`${BASE}/instruments/${id}/status`, { status, date, note }, { headers }))
      .then(r => r.data.data as Instrument),

  extend: (id: string, fields: { newValidTill: string; newClaimPeriodEnd?: string; note?: string; file?: File }) =>
    upload(`${BASE}/instruments/${id}/extensions`, multipart(fields)),

  attach: (id: string, file: File, label?: string) =>
    upload(`${BASE}/instruments/${id}/attachments`, multipart({ file, label })),

  removeAttachment: (id: string, attachmentId: string) =>
    withCsrf(headers => api.delete(`${BASE}/instruments/${id}/attachments/${attachmentId}`, { headers }))
      .then(r => r.data.data as Instrument),

  /** Downloads an attachment through the authenticated endpoint and saves it. */
  download: async (id: string, attachment: Attachment) => {
    const response = await api.get(`${BASE}/instruments/${id}/attachments/${attachment._id}`, {
      responseType: 'blob',
      timeout: 60000,
    });
    const url = URL.createObjectURL(response.data as Blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = attachment.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },

  dashboard: () => api.get(`${BASE}/dashboard`).then(r => r.data.data as ComplianceDashboard),

  lookup: (kind: 'project' | 'tender' | 'contact', q: string) =>
    api.get(`${BASE}/lookups/${kind}`, { params: { q } }).then(r => r.data.data as LookupItem[]),
};

export const formatINR = (amount?: number | null): string =>
  amount === undefined || amount === null
    ? '—'
    : amount.toLocaleString('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** Stored dates are calendar days (UTC midnight); shown without shifting a day. */
export const formatDay = (iso?: string | null): string =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    : '—';

/** "2026-12-31" for date inputs. */
export const dayInput = (iso?: string | null): string => (iso ? iso.slice(0, 10) : '');

export const errorMessage = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
