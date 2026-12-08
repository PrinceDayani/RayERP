import api from './api';
import { withCsrf } from './csrf';

export const EQUIPMENT_CATEGORIES = [
  'excavator', 'loader', 'crane', 'roller', 'concrete-mixer', 'batching-plant',
  'transit-mixer', 'tipper', 'dg-set', 'compressor', 'other'
] as const;
export type EquipmentCategory = typeof EQUIPMENT_CATEGORIES[number];
export type EquipmentStatus = 'available' | 'deployed' | 'under-maintenance' | 'breakdown' | 'disposed';
export type RateBasis = 'hour' | 'day' | 'month';
export type MeterType = 'hours' | 'km';
export type DocumentType = 'insurance' | 'fitness' | 'puc' | 'permit';
export const DOCUMENT_TYPES: DocumentType[] = ['insurance', 'fitness', 'puc', 'permit'];

export interface Ref { _id: string; name?: string }
export interface UserRef { _id: string; name: string; email?: string }
export interface VendorRef { _id: string; name: string; company?: string }
export interface ProjectRef { _id: string; name: string; jobNumber?: string; status?: string }
export interface OperatorRef { _id: string; employeeId: string; firstName: string; lastName?: string }
export interface EquipmentRef { _id: string; code: string; name: string; meterType?: MeterType; category?: EquipmentCategory }

export interface HireTerms {
  vendor?: VendorRef | string | null;
  vendorState?: string;
  vendorGstin?: string;
  rateBasis?: RateBasis;
  rate?: number;
  minimumBilling?: number;
  gstRate?: number;
}

export interface EquipmentDocument {
  type: DocumentType;
  number?: string;
  issuedOn?: string;
  expiresOn: string;
  notes?: string;
}

export interface Deployment {
  _id: string;
  equipment: EquipmentRef;
  project: ProjectRef;
  site?: string;
  fromDate: string;
  toDate?: string | null;
  status: 'active' | 'released';
  remarks?: string;
  deployedBy?: UserRef;
  releasedBy?: UserRef;
  releasedAt?: string;
}

export interface Equipment {
  _id: string;
  code: string;
  name: string;
  category: EquipmentCategory;
  make?: string;
  machineModel?: string;
  registrationNumber?: string;
  serialNumber?: string;
  year?: number;
  meterType: MeterType;
  ownership: 'owned' | 'hired';
  hire?: HireTerms;
  purchaseValue?: number;
  purchaseDate?: string;
  status: EquipmentStatus;
  currentDeployment?: { _id: string; project?: ProjectRef; site?: string; fromDate: string; toDate?: string | null } | null;
  documents: EquipmentDocument[];
  notes?: string;
  createdBy?: UserRef;
  createdAt: string;
  updatedAt: string;
  // Detail only
  lastMeterReading?: number | null;
  lastLogDate?: string | null;
  openBreakdowns?: number;
  activePlans?: number;
}

export interface EquipmentInput {
  code?: string;
  name: string;
  category: EquipmentCategory;
  make?: string;
  machineModel?: string;
  registrationNumber?: string;
  serialNumber?: string;
  year?: number | null;
  meterType: MeterType;
  ownership: 'owned' | 'hired';
  hire?: { vendor?: string; vendorState?: string; vendorGstin?: string; rateBasis?: RateBasis; rate?: number; minimumBilling?: number; gstRate?: number };
  purchaseValue?: number | null;
  purchaseDate?: string;
  notes?: string;
}

export type LogStatus = 'submitted' | 'approved' | 'rejected';

export interface EquipmentLog {
  _id: string;
  equipment: EquipmentRef;
  project: ProjectRef;
  date: string;
  meterUnit: MeterType;
  meterStart: number;
  meterEnd: number;
  workingHours: number;
  distanceKm?: number;
  idleHours: number;
  breakdownHours: number;
  fuelLitres: number;
  fuelCost: number;
  operator?: { employee?: OperatorRef | null; name?: string };
  remarks?: string;
  status: LogStatus;
  createdBy?: UserRef;
  approvedBy?: UserRef;
  approvedAt?: string;
  rejectedBy?: UserRef;
  rejectionReason?: string;
  fuelJournalEntry?: string | null;
  hireBill?: string | null;
}

export interface LogInput {
  equipment?: string;
  project: string;
  date: string;
  meterStart: number | '';
  meterEnd: number | '';
  workingHours?: number | '';
  idleHours?: number | '';
  breakdownHours?: number | '';
  fuelLitres?: number | '';
  fuelCost?: number | '';
  operatorEmployee?: string;
  operatorName?: string;
  remarks?: string;
}

export interface HireBillLine {
  project: ProjectRef | string;
  logCount: number;
  workingHours: number;
  billableDays: number;
  onHireDays: number;
  actualQuantity: number;
  minimumAdjustment: number;
  quantity: number;
  amount: number;
}

export interface HireBillComputation {
  rateBasis: RateBasis;
  rate: number;
  minimumBilling: number;
  lines: HireBillLine[];
  taxableAmount: number;
  gstRate: number;
  supplyType: 'intra-state' | 'inter-state' | 'exempt';
  companyState?: string;
  vendorState?: string;
  cgst: number;
  sgst: number;
  igst: number;
  totalAmount: number;
  logCount: number;
  totals: { actualQuantity: number; minimumQuantity: number; minimumAdjustment: number; pendingLogs: number };
}

export interface HireBill extends Omit<HireBillComputation, 'logCount' | 'totals'> {
  _id: string;
  billNumber: string;
  vendor: VendorRef;
  equipment: EquipmentRef;
  periodFrom: string;
  periodTo: string;
  billDate: string;
  vendorInvoiceNumber?: string;
  vendorInvoiceDate?: string;
  status: 'draft' | 'posted' | 'cancelled';
  journalEntry?: { _id: string; entryNumber: string } | string | null;
  reversalEntry?: { _id: string; entryNumber: string } | string | null;
  notes?: string;
  createdBy?: UserRef;
  postedBy?: UserRef;
  postedAt?: string;
  cancelledBy?: UserRef;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
  logs?: { _id: string; date: string; project?: ProjectRef; workingHours: number; idleHours: number; breakdownHours: number; meterStart: number; meterEnd: number }[];
}

export interface HireBillInput {
  vendor: string;
  equipment: string;
  periodFrom: string;
  periodTo: string;
  billDate?: string;
  gstRate?: number;
  vendorInvoiceNumber?: string;
  vendorInvoiceDate?: string;
  notes?: string;
}

export interface MaintenancePlan {
  _id: string;
  equipment: EquipmentRef;
  title: string;
  basis: 'meter' | 'days';
  interval: number;
  lastDoneOn?: string;
  lastDoneMeter?: number;
  nextDueOn?: string | null;
  nextDueMeter?: number | null;
  active: boolean;
  notes?: string;
}

export interface PlanInput {
  equipment?: string;
  title: string;
  basis: 'meter' | 'days';
  interval: number | '';
  lastDoneOn?: string;
  lastDoneMeter?: number | '';
  active?: boolean;
  notes?: string;
}

export type ServiceType = 'preventive' | 'repair' | 'breakdown' | 'inspection' | 'other';
export const SERVICE_TYPES: ServiceType[] = ['preventive', 'repair', 'breakdown', 'inspection', 'other'];

export interface ServiceRecord {
  _id: string;
  equipment: EquipmentRef;
  plan?: { _id: string; title: string } | null;
  date: string;
  type: ServiceType;
  description?: string;
  meterReading?: number;
  cost: number;
  vendor?: VendorRef | null;
  vendorName?: string;
  nextDueOn?: string | null;
  nextDueMeter?: number | null;
  createdBy?: UserRef;
}

export interface ServiceInput {
  equipment: string;
  plan?: string;
  breakdown?: string;
  date: string;
  type: ServiceType;
  description?: string;
  meterReading?: number | '';
  cost?: number | '';
  vendor?: string;
  vendorName?: string;
  nextDueOn?: string;
  nextDueMeter?: number | '';
}

export interface Breakdown {
  _id: string;
  equipment: EquipmentRef;
  project?: ProjectRef | null;
  reportedOn: string;
  description: string;
  cause?: string;
  status: 'open' | 'resolved';
  resolvedOn?: string;
  resolution?: string;
  repairCost?: number;
  reportedBy?: UserRef;
  resolvedBy?: UserRef;
}

export interface DueService {
  planId: string;
  title: string;
  basis: 'meter' | 'days';
  interval: number;
  equipment: { _id: string; code: string; name: string; meterType: MeterType };
  state: 'overdue' | 'due-soon';
  nextDueOn?: string | null;
  nextDueMeter?: number | null;
  currentMeter?: number | null;
  projectedDueOn?: string | null;
  daysLeft: number | null;
}

export interface ExpiringDocument {
  equipment: { _id: string; code: string; name: string; status: EquipmentStatus };
  type: DocumentType;
  number?: string;
  expiresOn: string;
  daysLeft: number;
}

export interface UtilisationRow {
  equipment: { _id: string; code?: string; name?: string; category?: EquipmentCategory; ownership?: string };
  project: { _id: string; name?: string };
  days: number;
  workingHours: number;
  idleHours: number;
  breakdownHours: number;
  availableHours: number;
  utilisation: number;
  availability: number;
  fuelLitres: number;
  fuelCost: number;
}

export interface PlantCostRow {
  project: { _id: string; name?: string };
  month: string;
  hire: number;
  fuel: number;
  fuelLitres: number;
  total: number;
}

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
const patch = <T>(url: string, body: unknown) => withCsrf(headers => api.patch(url, body, { headers })).then(r => r.data.data as T);
const del = (url: string) => withCsrf(headers => api.delete(url, { headers })).then(r => r.data);

export const plantAPI = {
  // Pickers
  projects: (search?: string) => getData<ProjectRef[]>('/plant/lookups/projects', { search }),
  vendors: (search?: string) => getData<VendorRef[]>('/plant/lookups/vendors', { search }),
  operators: (search?: string) => getData<OperatorRef[]>('/plant/lookups/operators', { search }),
  equipmentOptions: (params?: { vendor?: string; ownership?: string; search?: string }) =>
    getData<(EquipmentRef & { ownership: string; status: EquipmentStatus; hire?: HireTerms })[]>('/plant/lookups/equipment', params),

  // Equipment
  listEquipment: (params?: Query) => getPage<Equipment>('/plant/equipment', params),
  getEquipment: (id: string) => getData<Equipment>(`/plant/equipment/${id}`),
  createEquipment: (input: EquipmentInput) => post<Equipment>('/plant/equipment', input),
  updateEquipment: (id: string, input: Partial<EquipmentInput>) => put<Equipment>(`/plant/equipment/${id}`, input),
  setStatus: (id: string, status: 'available' | 'under-maintenance' | 'disposed') => patch<Equipment>(`/plant/equipment/${id}/status`, { status }),
  saveDocument: (id: string, type: DocumentType, doc: Omit<EquipmentDocument, 'type'>) => put<EquipmentDocument[]>(`/plant/equipment/${id}/documents/${type}`, doc),
  deleteDocument: (id: string, type: DocumentType) => del(`/plant/equipment/${id}/documents/${type}`),

  // Deployments
  listDeployments: (params?: Query) => getPage<Deployment>('/plant/deployments', params),
  deploy: (input: { equipment: string; project: string; site?: string; fromDate: string; toDate?: string; remarks?: string }) =>
    post<Deployment>('/plant/deployments', input),
  updateDeployment: (id: string, input: { site?: string; fromDate?: string; toDate?: string | null; remarks?: string }) =>
    put<Deployment>(`/plant/deployments/${id}`, input),
  release: (id: string, toDate?: string) => post<Deployment>(`/plant/deployments/${id}/release`, { toDate }),
  deleteDeployment: (id: string) => del(`/plant/deployments/${id}`),

  // Daily logs
  listLogs: (params?: Query) => getPage<EquipmentLog>('/plant/logs', params),
  createLog: (input: LogInput) => post<EquipmentLog>('/plant/logs', input),
  updateLog: (id: string, input: Partial<LogInput>) => put<EquipmentLog>(`/plant/logs/${id}`, input),
  deleteLog: (id: string) => del(`/plant/logs/${id}`),
  approveLog: (id: string) => post<EquipmentLog>(`/plant/logs/${id}/approve`),
  approveLogs: (ids: string[]) => post<{ approved: number; failed: { id: string; message: string }[] }>('/plant/logs/approve', { ids }),
  rejectLog: (id: string, reason: string) => post<EquipmentLog>(`/plant/logs/${id}/reject`, { reason }),
  reopenLog: (id: string, reason?: string) => post<EquipmentLog>(`/plant/logs/${id}/reopen`, { reason }),

  // Hire bills
  listHireBills: (params?: Query) => getPage<HireBill>('/plant/hire-bills', params),
  getHireBill: (id: string) => getData<HireBill>(`/plant/hire-bills/${id}`),
  previewHireBill: (input: HireBillInput) => post<HireBillComputation>('/plant/hire-bills/preview', input),
  createHireBill: (input: HireBillInput) => post<HireBill>('/plant/hire-bills', input),
  postHireBill: (id: string) => post<HireBill>(`/plant/hire-bills/${id}/post`),
  cancelHireBill: (id: string, reason: string) => post<HireBill>(`/plant/hire-bills/${id}/cancel`, { reason }),

  // Maintenance
  listPlans: (params?: Query) => getPage<MaintenancePlan>('/plant/maintenance/plans', params),
  createPlan: (input: PlanInput) => post<MaintenancePlan>('/plant/maintenance/plans', input),
  updatePlan: (id: string, input: Partial<PlanInput>) => put<MaintenancePlan>(`/plant/maintenance/plans/${id}`, input),
  deletePlan: (id: string) => del(`/plant/maintenance/plans/${id}`),
  dueServices: (params?: { days?: number; equipment?: string }) => getData<DueService[]>('/plant/maintenance/due', params),
  listServices: (params?: Query) => getPage<ServiceRecord>('/plant/maintenance/services', params),
  createService: (input: ServiceInput) => post<ServiceRecord>('/plant/maintenance/services', input),
  deleteService: (id: string) => del(`/plant/maintenance/services/${id}`),
  listBreakdowns: (params?: Query) => getPage<Breakdown>('/plant/maintenance/breakdowns', params),
  reportBreakdown: (input: { equipment: string; project?: string; reportedOn?: string; description: string; cause?: string }) =>
    post<Breakdown>('/plant/maintenance/breakdowns', input),
  resolveBreakdown: (id: string, input: { resolvedOn?: string; resolution?: string; repairCost?: number | '' }) =>
    post<Breakdown>(`/plant/maintenance/breakdowns/${id}/resolve`, input),

  // Reports
  utilisation: (params: { from?: string; to?: string; project?: string; equipment?: string }) =>
    getData<{ from: string; to: string; rows: UtilisationRow[] }>('/plant/reports/utilisation', params),
  plantCost: (params: { fromMonth?: string; toMonth?: string; project?: string }) =>
    getData<{ fromMonth: string; toMonth: string; rows: PlantCostRow[] }>('/plant/reports/plant-cost', params),
  expiringDocuments: (days = 30) => getData<ExpiringDocument[]>('/plant/reports/expiring-documents', { days }),
};

export const plantError = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;
