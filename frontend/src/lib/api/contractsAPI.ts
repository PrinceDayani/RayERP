import api from './api';
import { withCsrf } from './csrf';

export interface UserRef { _id: string; name: string; email?: string }

// --- Measurement book ------------------------------------------------------

export type MeasurementStatus = 'draft' | 'submitted' | 'verified' | 'rejected';
export type MeasurementScope = 'client' | 'subcontract';

export interface DimensionRow {
  description?: string;
  nos?: number;
  length?: number;
  breadth?: number;
  depth?: number;
  deduct?: boolean;
  quantity?: number;
}

export interface MeasurementPhoto { photoId: string; size: number; uploadedAt: string }

export interface Measurement {
  _id: string;
  mbNumber: string;
  project: string;
  scope: MeasurementScope;
  boq?: string;
  boqItemId?: string;
  workOrder?: { _id: string; woNumber: string; title: string; subcontractorName: string } | string | null;
  woItemId?: string;
  itemCode?: string;
  itemDescription: string;
  date: string;
  location?: string;
  description?: string;
  dimensions: DimensionRow[];
  directQuantity?: number;
  quantity: number;
  unit: string;
  photos: MeasurementPhoto[];
  measuredBy?: UserRef;
  checkedBy?: UserRef;
  createdBy?: UserRef;
  status: MeasurementStatus;
  submittedAt?: string;
  verifiedAt?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  raBill?: { _id: string; raNumber: string; billNumber?: string; status: string } | string | null;
  subcontractBill?: { _id: string; billNumber?: string; sequence: number; status: string } | string | null;
  remarks?: string;
  createdAt: string;
}

export interface MeasurementInput {
  project: string;
  scope: MeasurementScope;
  boq?: string;
  boqItemId?: string;
  workOrder?: string;
  woItemId?: string;
  date: string;
  location?: string;
  description?: string;
  remarks?: string;
  dimensions?: DimensionRow[];
  directQuantity?: number;
  measuredBy?: string;
}

// --- Lookups ----------------------------------------------------------------

export interface LookupBoqItem {
  _id: string;
  itemCode: string;
  description: string;
  unit: string;
  unitRate: number;
  plannedQuantity: number;
  actualQuantity: number;
  category: string;
}

export interface LookupBoq { _id: string; version: number; status: string; currency: string; items: LookupBoqItem[] }

export interface WorkOrderItemRef {
  _id: string;
  description: string;
  unit: string;
  quantity: number;
  unitRate: number;
  amount: number;
  boqItemId?: string;
}

export interface LookupWorkOrder {
  _id: string;
  woNumber: string;
  title: string;
  status: string;
  subcontractor: string;
  subcontractorName: string;
  retentionPercentage: number;
  totalAmount: number;
  totalPaid: number;
  items: WorkOrderItemRef[];
  currency: string;
  boq?: string;
}

export interface ContractLookups {
  project: { _id: string; name: string; currency?: string };
  boqs: LookupBoq[];
  workOrders: LookupWorkOrder[];
  people: UserRef[];
}

// --- Contract settings and advances -----------------------------------------

export interface ContractTerms {
  retentionPercent: number;
  advanceRecoveryPercent: number;
  tdsPercent: number;
  labourCessPercent: number;
  securityDepositPercent: number;
  gstRate: number;
  clientGstin?: string;
  clientStateCode?: string;
}

export interface ContractSettings extends ContractTerms {
  defaults: Omit<ContractTerms, 'clientGstin' | 'clientStateCode'>;
  client: { _id?: string; name: string; company?: string } | null;
  companyStateCode?: string;
  companyState?: string;
  clientStateFromAddress?: string;
  clientState?: string;
  advances: { received: number; recovered: number; outstanding: number };
}

export interface ContractSettingsInput extends Partial<Omit<ContractTerms, 'clientStateCode'>> {
  clientState?: string;
}

export interface ClientAdvance {
  _id: string;
  date: string;
  amount: number;
  bankReference?: string;
  remarks?: string;
  status: 'posted' | 'cancelled';
  cancelReason?: string;
  createdBy?: UserRef;
}

// --- Client RA bills --------------------------------------------------------

export type RABillStatus = 'draft' | 'submitted' | 'certified' | 'paid' | 'cancelled';

export interface RABillLine {
  boqItemId: string;
  itemCode: string;
  description: string;
  unit: string;
  rate: number;
  plannedQty: number;
  previousQty: number;
  thisQty: number;
  cumulativeQty: number;
  previousAmount: number;
  thisAmount: number;
  cumulativeAmount: number;
  certifiedQty?: number;
  certifiedAmount?: number;
}

export interface RABillTotals {
  gross: number;
  retention: number;
  advanceRecovery: number;
  tds: number;
  labourCess: number;
  securityDeposit: number;
  otherDeductions: number;
  totalDeductions: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstTotal: number;
  netReceivable: number;
}

export interface AmountLine { description: string; amount: number }

export interface RABillDeductions {
  retentionPercent: number;
  advanceRecoveryMode: 'amount' | 'percent';
  advanceRecoveryValue: number;
  tdsPercent: number;
  labourCessPercent: number;
  securityDepositPercent: number;
  others: AmountLine[];
}

export interface RABillGst {
  rate: number;
  type: 'INTRA' | 'INTER';
  companyStateCode?: string;
  clientStateCode?: string;
  clientGstin?: string;
}

export interface RABillGstInput { rate?: number; type?: 'INTRA' | 'INTER'; clientGstin?: string; clientState?: string }

export interface RABillReceipt { _id: string; date: string; amount: number; bankReference?: string; recordedBy?: UserRef }

export interface RABill {
  _id: string;
  project: { _id: string; name: string } | string;
  boq: { _id: string; version: number; status?: string; currency?: string } | string;
  raSequence: number;
  raNumber: string;
  billNumber?: string;
  periodFrom: string;
  periodTo: string;
  billDate: string;
  status: RABillStatus;
  lines: RABillLine[];
  measurements: string[];
  deductions: RABillDeductions;
  gst: RABillGst;
  claimed: RABillTotals;
  certified?: RABillTotals;
  certifiedDate?: string;
  certificateReference?: string;
  certificationRemarks?: string;
  certifiedBy?: UserRef;
  receipts: RABillReceipt[];
  receivedAmount: number;
  journalEntry?: string;
  reversalJournalEntry?: string;
  submittedBy?: UserRef;
  submittedAt?: string;
  returnReason?: string;
  cancelledBy?: UserRef;
  cancelReason?: string;
  remarks?: string;
  createdBy?: UserRef;
  createdAt: string;
  advanceOutstanding?: number;
  warnings?: string[];
}

export interface RABillInput {
  project?: string;
  boq?: string;
  periodFrom?: string;
  periodTo?: string;
  billDate?: string;
  remarks?: string;
  deductions?: Partial<RABillDeductions>;
  gst?: RABillGstInput;
}

export interface RABillPreview {
  boq: { _id: string; version: number; status: string };
  periodFrom: string;
  periodTo: string;
  lines: RABillLine[];
  measurementCount: number;
  deductions: RABillDeductions;
  gst: RABillGst;
  claimed: RABillTotals;
  advanceOutstanding: number;
  warnings: string[];
}

// --- Subcontractor bills ----------------------------------------------------

export type SubBillStatus = 'draft' | 'submitted' | 'approved' | 'paid' | 'cancelled';
export type DeducteeType = 'individual_huf' | 'other';
export type PaymentMethod = 'bank-transfer' | 'cheque' | 'cash' | 'upi' | 'other';

export interface SubBillLine {
  woItemId: string;
  boqItemId?: string;
  description: string;
  unit: string;
  rate: number;
  contractQty: number;
  previousQty: number;
  thisQty: number;
  cumulativeQty: number;
  previousAmount: number;
  thisAmount: number;
  cumulativeAmount: number;
}

export interface SubBillTotals {
  gross: number;
  retention: number;
  tds: number;
  materialRecovery: number;
  advanceRecovery: number;
  penalties: number;
  otherDeductions: number;
  totalDeductions: number;
  cgst: number;
  sgst: number;
  igst: number;
  gstTotal: number;
  netPayable: number;
}

export interface SubBillDeductions {
  retentionPercent: number;
  tdsPercent: number;
  deducteeType: DeducteeType;
  materialRecovery: number;
  materialRecoveryNote?: string;
  advanceRecovery: number;
  penalties: AmountLine[];
  others: AmountLine[];
}

export interface SubBillGst {
  registered: boolean;
  rate: number;
  type: 'INTRA' | 'INTER';
  companyStateCode?: string;
  subcontractorStateCode?: string;
  subcontractorGstin?: string;
}

export interface SubBillGstInput {
  registered?: boolean;
  rate?: number;
  type?: 'INTRA' | 'INTER';
  subcontractorGstin?: string;
  subcontractorState?: string;
}

export interface SubBillPayment { _id: string; date: string; amount: number; method: PaymentMethod; reference?: string; recordedBy?: UserRef }

export interface SubBill {
  _id: string;
  project: { _id: string; name: string } | string;
  workOrder: { _id: string; woNumber: string; title: string; status?: string; retentionPercentage?: number } | string;
  subcontractor: string;
  subcontractorName: string;
  sequence: number;
  billNumber?: string;
  subcontractorInvoiceNumber?: string;
  subcontractorInvoiceDate?: string;
  periodFrom: string;
  periodTo: string;
  billDate: string;
  status: SubBillStatus;
  lines: SubBillLine[];
  measurements: string[];
  deductions: SubBillDeductions;
  gst: SubBillGst;
  totals: SubBillTotals;
  payments: SubBillPayment[];
  paidAmount: number;
  journalEntry?: string;
  submittedBy?: UserRef;
  approvedBy?: UserRef;
  approvedAt?: string;
  returnReason?: string;
  cancelReason?: string;
  remarks?: string;
  createdBy?: UserRef;
  createdAt: string;
  advanceOutstanding?: number;
  warnings?: string[];
}

export interface SubBillInput {
  workOrder?: string;
  periodFrom?: string;
  periodTo?: string;
  billDate?: string;
  subcontractorInvoiceNumber?: string;
  subcontractorInvoiceDate?: string;
  remarks?: string;
  deductions?: Partial<SubBillDeductions>;
  gst?: SubBillGstInput;
}

export interface SubBillPreview {
  periodFrom: string;
  periodTo: string;
  lines: SubBillLine[];
  measurementCount: number;
  deductions: SubBillDeductions;
  gst: SubBillGst;
  totals: SubBillTotals;
  advanceOutstanding: number;
  warnings: string[];
}

// --- Contract labour --------------------------------------------------------

export const LABOUR_TRADES = ['mason', 'carpenter', 'bar-bender', 'helper', 'operator', 'other'] as const;
export type LabourTrade = typeof LABOUR_TRADES[number];

export interface LabourRow { trade: LabourTrade; count: number; hours: number; remarks?: string }

export interface LabourEntry {
  _id: string;
  project: string;
  subcontractor: { _id: string; name: string; company?: string } | string;
  workOrder?: { _id: string; woNumber: string; title: string } | string | null;
  date: string;
  rows: LabourRow[];
  remarks?: string;
  recordedBy?: UserRef;
}

export interface LabourSummary {
  month: string;
  subcontractors: {
    subcontractor: { _id: string; name: string; company?: string };
    days: number;
    manDays: number;
    manHours: number;
    trades: { trade: LabourTrade; manDays: number; manHours: number }[];
  }[];
}

// --- Progress ---------------------------------------------------------------

export interface ProgressItem {
  boqItemId: string;
  itemCode: string;
  description: string;
  category: string;
  unit: string;
  rate: number;
  plannedQty: number;
  plannedAmount: number;
  executedQty: number;
  measuredQty: number;
  executedAmount: number;
  percentComplete: number;
  billedQty: number;
  billedAmount: number;
  certifiedAmount: number;
}

export interface ProjectProgress {
  boq: { _id: string; version: number; status: string; currency: string } | null;
  items: ProgressItem[];
  totals: {
    plannedValue: number;
    earnedValue: number;
    percentComplete: number;
    billedToDate: number;
    certifiedToDate: number;
    receivedToDate: number;
    costToDate: number;
    costToComplete: number;
    cpi: number | null;
    estimateAtCompletion: number | null;
  } | null;
  costToDate: number;
}

// --- Client -----------------------------------------------------------------

export interface Page<T> {
  items: T[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

type Query = Record<string, string | number | boolean | undefined>;

const clean = (params: Query = {}) =>
  Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all'));

const getPage = <T>(url: string, params?: Query) =>
  api.get(url, { params: clean(params) }).then(r => ({ items: r.data.data as T[], pagination: r.data.pagination }) as Page<T>);
const getData = <T>(url: string, params?: Query) => api.get(url, { params: clean(params) }).then(r => r.data.data as T);
const post = <T>(url: string, body: unknown = {}) => withCsrf(headers => api.post(url, body, { headers })).then(r => r.data.data as T);
const put = <T>(url: string, body: unknown) => withCsrf(headers => api.put(url, body, { headers })).then(r => r.data.data as T);
const del = (url: string) => withCsrf(headers => api.delete(url, { headers })).then(r => r.data);

const BASE = '/contracts';

export const contractsAPI = {
  // Project
  lookups: (projectId: string) => getData<ContractLookups>(`${BASE}/projects/${projectId}/lookups`),
  progress: (projectId: string, boq?: string) => getData<ProjectProgress>(`${BASE}/projects/${projectId}/progress`, { boq }),
  settings: (projectId: string) => getData<ContractSettings>(`${BASE}/projects/${projectId}/settings`),
  saveSettings: (projectId: string, input: ContractSettingsInput) => put<ContractTerms>(`${BASE}/projects/${projectId}/settings`, input),

  // Client advances
  listAdvances: (params: Query) => getPage<ClientAdvance>(`${BASE}/advances`, params),
  createAdvance: (input: { project: string; date?: string; amount: number; bankReference?: string; remarks?: string }) =>
    post<ClientAdvance>(`${BASE}/advances`, input),
  cancelAdvance: (id: string, reason: string) => post<ClientAdvance>(`${BASE}/advances/${id}/cancel`, { reason }),

  // Measurement book
  listMeasurements: (params: Query) => getPage<Measurement>(`${BASE}/measurements`, params),
  getMeasurement: (id: string) => getData<Measurement>(`${BASE}/measurements/${id}`),
  createMeasurement: (input: MeasurementInput) => post<Measurement>(`${BASE}/measurements`, input),
  updateMeasurement: (id: string, input: MeasurementInput) => put<Measurement>(`${BASE}/measurements/${id}`, input),
  deleteMeasurement: (id: string) => del(`${BASE}/measurements/${id}`),
  submitMeasurement: (id: string) => post<Measurement>(`${BASE}/measurements/${id}/submit`),
  verifyMeasurement: (id: string) => post<Measurement>(`${BASE}/measurements/${id}/verify`),
  rejectMeasurement: (id: string, reason: string) => post<Measurement>(`${BASE}/measurements/${id}/reject`, { reason }),
  reopenMeasurement: (id: string, reason: string) => post<Measurement>(`${BASE}/measurements/${id}/reopen`, { reason }),
  uploadPhoto: (id: string, file: File) => {
    const form = new FormData();
    form.append('photo', file);
    return withCsrf(headers =>
      api.post(`${BASE}/measurements/${id}/photos`, form, { headers: { ...headers, 'Content-Type': 'multipart/form-data' }, timeout: 60000 })
    ).then(r => r.data.data as { photoId: string });
  },
  /** The photo as a blob, read through the authenticated API (photos are not publicly served). */
  photoBlob: (id: string, photoId: string) =>
    api.get(`${BASE}/measurements/${id}/photos/${photoId}`, { responseType: 'blob' }).then(r => r.data as Blob),
  deletePhoto: (id: string, photoId: string) => del(`${BASE}/measurements/${id}/photos/${photoId}`),

  // Client RA bills
  listRaBills: (params: Query) => getPage<RABill>(`${BASE}/ra-bills`, params),
  getRaBill: (id: string) => getData<RABill>(`${BASE}/ra-bills/${id}`),
  raBillAnnexure: (id: string) => getData<Measurement[]>(`${BASE}/ra-bills/${id}/annexure`),
  previewRaBill: (input: RABillInput) => post<RABillPreview>(`${BASE}/ra-bills/preview`, input),
  createRaBill: (input: RABillInput) => post<RABill>(`${BASE}/ra-bills`, input),
  updateRaBill: (id: string, input: RABillInput) => put<RABill>(`${BASE}/ra-bills/${id}`, input),
  deleteRaBill: (id: string) => del(`${BASE}/ra-bills/${id}`),
  submitRaBill: (id: string) => post<RABill>(`${BASE}/ra-bills/${id}/submit`),
  returnRaBill: (id: string, reason: string) => post<RABill>(`${BASE}/ra-bills/${id}/return`, { reason }),
  certifyRaBill: (id: string, input: { certifiedDate?: string; certificateReference?: string; remarks?: string; lines: { boqItemId: string; certifiedQty: number }[] }) =>
    post<RABill>(`${BASE}/ra-bills/${id}/certify`, input),
  recordReceipt: (id: string, input: { date?: string; amount: number; bankReference?: string }) =>
    post<RABill>(`${BASE}/ra-bills/${id}/receipts`, input),
  cancelRaBill: (id: string, reason: string) => post<RABill>(`${BASE}/ra-bills/${id}/cancel`, { reason }),

  // Subcontractor bills
  listSubBills: (params: Query) => getPage<SubBill>(`${BASE}/subcontract-bills`, params),
  getSubBill: (id: string) => getData<SubBill>(`${BASE}/subcontract-bills/${id}`),
  subBillAnnexure: (id: string) => getData<Measurement[]>(`${BASE}/subcontract-bills/${id}/annexure`),
  previewSubBill: (input: SubBillInput) => post<SubBillPreview>(`${BASE}/subcontract-bills/preview`, input),
  createSubBill: (input: SubBillInput) => post<SubBill>(`${BASE}/subcontract-bills`, input),
  updateSubBill: (id: string, input: SubBillInput) => put<SubBill>(`${BASE}/subcontract-bills/${id}`, input),
  deleteSubBill: (id: string) => del(`${BASE}/subcontract-bills/${id}`),
  submitSubBill: (id: string) => post<SubBill>(`${BASE}/subcontract-bills/${id}/submit`),
  returnSubBill: (id: string, reason: string) => post<SubBill>(`${BASE}/subcontract-bills/${id}/return`, { reason }),
  approveSubBill: (id: string) => post<SubBill>(`${BASE}/subcontract-bills/${id}/approve`),
  paySubBill: (id: string, input: { amount: number; date?: string; method?: PaymentMethod; reference?: string; notes?: string }) =>
    post<SubBill>(`${BASE}/subcontract-bills/${id}/payments`, input),
  cancelSubBill: (id: string, reason: string) => post<SubBill>(`${BASE}/subcontract-bills/${id}/cancel`, { reason }),

  // Contract labour
  listLabour: (params: Query) => getPage<LabourEntry>(`${BASE}/labour`, params),
  labourSummary: (params: { project: string; month: string; subcontractor?: string }) => getData<LabourSummary>(`${BASE}/labour/summary`, params),
  createLabour: (input: { project: string; subcontractor: string; workOrder?: string; date: string; rows: LabourRow[]; remarks?: string }) =>
    post<LabourEntry>(`${BASE}/labour`, input),
  updateLabour: (id: string, input: { rows: LabourRow[]; remarks?: string; workOrder?: string }) => put<LabourEntry>(`${BASE}/labour/${id}`, input),
  deleteLabour: (id: string) => del(`${BASE}/labour/${id}`),
};

export const contractsError = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
