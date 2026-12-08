import api from '../api';
import { withCsrf } from '../csrf';

// Payroll (HR rail): salary structures, pay runs, payslips, advances and full & final settlements.
// Mounted at /api/payroll. Amounts are rupees; calendar days are YYYY-MM-DD strings or UTC-midnight ISO dates.

export const PAY_RUN_STATUSES = ['draft', 'computed', 'approved', 'posted', 'paid'] as const;
export type PayRunStatus = typeof PAY_RUN_STATUSES[number];
export type PayslipStatus = 'computed' | 'approved' | 'posted' | 'paid';
export const ADVANCE_STATUSES = ['pending', 'active', 'closed', 'cancelled'] as const;
export type AdvanceStatus = typeof ADVANCE_STATUSES[number];
export const SETTLEMENT_STATUSES = ['draft', 'approved', 'posted', 'paid', 'cancelled'] as const;
export type SettlementStatus = typeof SETTLEMENT_STATUSES[number];
export type ScopeType = 'all' | 'department' | 'location';
export type NoticeType = 'none' | 'recover' | 'pay';
export type ExportType = 'ecr' | 'esi' | 'pt-tds' | 'bank';

export interface UserRef { _id: string; name: string; email?: string }
export interface JournalRef { _id: string; entryNumber: string }

export interface Pagination { page: number; limit: number; total: number; pages: number }
export interface Paged<T> { data: T[]; pagination: Pagination }

export interface PtSlab {
  state: string;
  fromAmount: number;
  toAmount?: number | null;
  monthlyTax: number;
  februaryTax?: number | null;
}

export interface PayrollSettings {
  pf: {
    employeeRate: number;
    employerRate: number;
    epsRate: number;
    wageCeiling: number;
    computeOnActualBasic: boolean;
    edliRate: number;
    adminChargesRate: number;
    epsAgeLimit: number;
  };
  esi: { employeeRate: number; employerRate: number; wageCeiling: number };
  ptSlabs: PtSlab[];
  ptConfigured: boolean;
  unpaidLeaveTypes: string[];
  unmarkedDays: 'lop' | 'present';
  settlement: {
    encashmentDivisor: number;
    gratuityDays: number;
    gratuityDivisor: number;
    gratuityMinYears: number;
    gratuityCap: number;
    noticePayDivisor: number;
  };
  leaveTypes: string[];
  updatedAt?: string;
}

export type PayrollSettingsInput = Partial<Pick<PayrollSettings, 'pf' | 'esi' | 'ptSlabs' | 'unpaidLeaveTypes' | 'unmarkedDays' | 'settlement'>>;

export interface Allowance { name: string; amount: number }

export interface Components {
  basic: number;
  da: number;
  hra: number;
  conveyance: number;
  specialAllowance: number;
  otherAllowances: Allowance[];
}

export interface PayrollEmployee {
  _id: string;
  employeeId: string;
  name: string;
  department?: string;
  designation?: string;
  workLocation?: string;
  status: string;
  recordedMonthlyGross: number | null;
  structure: { _id: string; effectiveFrom: string; monthlyGross: number; pfApplicable: boolean; esiApplicable: boolean } | null;
}

export interface SalaryStructure extends Components {
  _id: string;
  employee: string;
  effectiveFrom: string;
  pfApplicable: boolean;
  esiApplicable: boolean;
  esiIpNumber?: string;
  ptState?: string;
  remarks?: string;
  monthlyGross: number;
  locked: boolean;
  createdBy?: UserRef;
  updatedBy?: UserRef;
  updatedAt: string;
}

export interface EmployeeStructures {
  employee: {
    _id: string;
    employeeId: string;
    name: string;
    department?: string;
    designation?: string;
    workLocation?: string;
    status: string;
    dateOfJoining?: string;
  };
  fromEmployeeRecord: {
    monthlyGross: number | null;
    annualSalary: number | null;
    pfApplicable: boolean;
    esiApplicable: boolean;
    monthlyTds: number | null;
    employmentCategory: string | null;
    ptState: string | null;
  };
  history: SalaryStructure[];
}

export interface StructureInput extends Components {
  employee?: string;
  /** YYYY-MM */
  effectiveFrom: string;
  pfApplicable: boolean;
  esiApplicable: boolean;
  esiIpNumber?: string;
  ptState?: string;
  remarks?: string;
}

export interface PayRunTotals {
  employees: number;
  gross: number;
  pf: number;
  esi: number;
  pt: number;
  tds: number;
  advance: number;
  otherDeductions: number;
  deductions: number;
  net: number;
  employerEpf: number;
  employerEps: number;
  employerEdli: number;
  employerPfAdmin: number;
  employerEsi: number;
}

export interface PayRun {
  _id: string;
  number: string;
  year: number;
  month: number;
  scope: { type: ScopeType; value?: string };
  status: PayRunStatus;
  totals: PayRunTotals;
  skipped?: { employee: string; name: string; reason: string }[];
  remarks?: string;
  createdBy?: UserRef;
  preparedBy?: UserRef;
  preparedAt?: string;
  approvedBy?: UserRef;
  approvedAt?: string;
  postedBy?: UserRef;
  postedAt?: string;
  journalEntry?: JournalRef;
  paidBy?: UserRef;
  paidAt?: string;
  paymentDate?: string;
  bankReference?: string;
  paymentJournalEntry?: JournalRef;
  reversals?: { journalEntry?: JournalRef; reason: string; by?: UserRef; at: string }[];
  createdAt: string;
}

export interface PayslipDays {
  calendarDays: number;
  employmentDays: number;
  weeklyOffs: number;
  holidays: number;
  workingDays: number;
  presentDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  computedLopDays: number;
  offDaysWorked: number;
  lopDays: number;
  payableDays: number;
}

export interface PayslipInputs {
  overtime: number;
  arrears: number;
  otherEarnings: number;
  otherDeductions: number;
  lopOverride?: number | null;
  note?: string;
}

export interface Payslip {
  _id: string;
  run: string;
  runNumber: string;
  employee: string;
  year: number;
  month: number;
  status: PayslipStatus;
  employeeSnapshot: {
    employeeId: string;
    name: string;
    department?: string;
    designation?: string;
    location?: string;
    dateOfJoining?: string;
    uan?: string;
    esiIpNumber?: string;
    bankName?: string;
    accountLast4?: string;
  };
  monthlyGross?: number;
  pfApplicable?: boolean;
  esiApplicable?: boolean;
  days: PayslipDays;
  inputs: PayslipInputs;
  earnings: Components & { overtime: number; arrears: number; otherEarnings: number };
  grossEarnings: number;
  statutory?: { pfWages: number; epfWages: number; epsWages: number; edliWages: number; esiWages: number; esiCovered: boolean };
  deductions: { pf: number; esi: number; pt: number; tds: number; advance: number; other: number };
  advanceRecoveries?: { advance: string; number: string; amount: number }[];
  totalDeductions: number;
  netPay: number;
  employer: { epf: number; eps: number; edli: number; pfAdmin: number; esi: number };
  notes: string[];
}

/** Row of the payslip register and self-service list. */
export interface PayslipSummary {
  _id: string;
  run: string;
  runNumber: string;
  employee: string;
  year: number;
  month: number;
  status: PayslipStatus;
  employeeSnapshot: { employeeId: string; name: string; department?: string };
  days: { payableDays: number; lopDays: number };
  grossEarnings: number;
  totalDeductions: number;
  netPay: number;
}

export interface InputLine extends PayslipInputs { payslip: string }

export interface ExportIssue { employeeId: string; name: string; reason: string }
export interface ExportFile {
  filename: string;
  mimeType: string;
  content: string;
  rows: number;
  skipped: ExportIssue[];
  warnings: ExportIssue[];
}

export interface EmployeeRef { _id: string; employeeId: string; firstName: string; lastName?: string; department?: string }

export interface SalaryAdvance {
  _id: string;
  number: string;
  employee: EmployeeRef;
  type: 'advance' | 'loan';
  amount: number;
  purpose?: string;
  instalmentAmount: number;
  instalments: number;
  recoveryStartYear: number;
  recoveryStartMonth: number;
  status: AdvanceStatus;
  recoveredAmount: number;
  balance: number;
  disbursementDate?: string;
  bankReference?: string;
  createdBy?: UserRef;
  createdAt: string;
  // Detail only
  recoveries?: {
    source: 'payroll' | 'settlement';
    run?: { _id: string; number: string };
    settlement?: { _id: string; number: string };
    year: number;
    month: number;
    amount: number;
    at: string;
  }[];
  schedule?: { year: number; month: number; amount: number }[];
  disbursedBy?: UserRef;
  journalEntry?: JournalRef;
  cancelledBy?: UserRef;
  cancelledAt?: string;
  cancelReason?: string;
  reversalJournalEntry?: JournalRef;
}

export interface AdvanceInput {
  employee?: string;
  type: 'advance' | 'loan';
  amount: number;
  purpose?: string;
  instalmentAmount?: number;
  instalments?: number;
  recoveryStartYear: number;
  recoveryStartMonth: number;
}

export interface SettlementInputs {
  pendingSalaryDays: number;
  leaveEncashmentDays: number;
  noticeType: NoticeType;
  noticeDays: number;
  tds: number;
  otherEarnings: number;
  otherEarningsNote?: string;
  otherDeductions: number;
  otherDeductionsNote?: string;
  remarks?: string;
}

export interface SettlementStatement {
  pendingSalary: {
    days: number;
    calendarDays: number;
    earnings: Components;
    gross: number;
    pf: number;
    esi: number;
    pt: number;
    tds: number;
    employer: { epf: number; eps: number; edli: number; pfAdmin: number; esi: number };
  };
  leaveEncashment: { days: number; rate: number; amount: number };
  gratuity: { eligible: boolean; years: number; wage: number; amount: number; capped: boolean };
  noticePay: { type: NoticeType; days: number; rate: number; amount: number };
  advanceRecovery: { amount: number; items: { advance: string; number: string; amount: number }[] };
  otherEarnings: number;
  otherDeductions: number;
  totalEarnings: number;
  totalDeductions: number;
  netPayable: number;
}

export interface Settlement {
  _id: string;
  number: string;
  employee: string;
  lastWorkingDay: string;
  status: SettlementStatus;
  employeeSnapshot: { employeeId: string; name: string; department?: string; designation?: string; dateOfJoining?: string };
  monthly?: Components;
  monthlyGross?: number;
  service: { years: number; months: number; days: number };
  inputs?: SettlementInputs;
  statement: SettlementStatement;
  notes?: string[];
  createdBy?: UserRef;
  preparedBy?: UserRef;
  approvedBy?: UserRef;
  approvedAt?: string;
  postedBy?: UserRef;
  postedAt?: string;
  journalEntry?: JournalRef;
  paidBy?: UserRef;
  paymentDate?: string;
  bankReference?: string;
  paymentJournalEntry?: JournalRef;
  cancelledBy?: UserRef;
  cancelledAt?: string;
  cancelReason?: string;
  createdAt: string;
}

export interface SettlementPrefill {
  employee: {
    _id: string;
    employeeId: string;
    name: string;
    department?: string;
    designation?: string;
    dateOfJoining?: string;
    status: string;
  };
  structure: (Components & { _id: string; effectiveFrom: string; monthlyGross: number }) | null;
  service: { years: number; months: number; days: number };
  paidInMonth: { runNumber: string; status: PayslipStatus } | null;
  suggested: { pendingSalaryDays: number; tds: number };
  advances: { advance: string; number: string; balance: number }[];
  existingSettlement: { _id: string; number: string; status: SettlementStatus } | null;
}

export interface PaymentInput { paymentDate: string; bankReference: string }

const BASE = '/payroll';
// Computing a large run or building a PDF can take longer than the client default.
const LONG = { timeout: 120000 };

const data = <T>(p: Promise<{ data: { data: T } }>) => p.then(r => r.data.data);
const paged = <T>(p: Promise<{ data: Paged<T> }>) => p.then(r => ({ data: r.data.data, pagination: r.data.pagination }));
const post = <T>(url: string, body: unknown = {}, extra: object = {}) =>
  withCsrf(headers => api.post(url, body, { headers, ...extra })).then(r => r.data.data as T);
const put = <T>(url: string, body: unknown) => withCsrf(headers => api.put(url, body, { headers })).then(r => r.data.data as T);
const del = (url: string) => withCsrf(headers => api.delete(url, { headers }));
// A failed blob request carries its JSON error body as a Blob; parse it so errorMessage can read it.
const blob = (url: string) =>
  api.get(url, { responseType: 'blob', ...LONG })
    .then(r => r.data as Blob)
    .catch(async error => {
      const body = error?.response?.data;
      if (body instanceof Blob && body.type.includes('json')) error.response.data = JSON.parse(await body.text());
      throw error;
    });

export const payrollAPI = {
  getSettings: () => data<PayrollSettings>(api.get(`${BASE}/settings`)),
  updateSettings: (input: PayrollSettingsInput) => put<PayrollSettings>(`${BASE}/settings`, input),

  scopeOptions: () => data<{ departments: string[]; locations: string[] }>(api.get(`${BASE}/scope-options`)),
  listEmployees: (params: { search?: string; department?: string; location?: string; status?: 'all'; page?: number; limit?: number } = {}) =>
    paged<PayrollEmployee>(api.get(`${BASE}/employees`, { params })),

  getEmployeeStructures: (employeeId: string) => data<EmployeeStructures>(api.get(`${BASE}/structures/employee/${employeeId}`)),
  createStructure: (input: StructureInput & { employee: string }) => post<SalaryStructure>(`${BASE}/structures`, input),
  updateStructure: (id: string, input: StructureInput) => put<SalaryStructure>(`${BASE}/structures/${id}`, input),
  deleteStructure: (id: string) => del(`${BASE}/structures/${id}`),

  listRuns: (params: { year?: number; status?: PayRunStatus; page?: number; limit?: number } = {}) =>
    paged<PayRun>(api.get(`${BASE}/runs`, { params })),
  createRun: (input: { year: number; month: number; scope: { type: ScopeType; value?: string }; remarks?: string }) =>
    post<PayRun>(`${BASE}/runs`, input),
  getRun: (id: string) => data<PayRun>(api.get(`${BASE}/runs/${id}`)),
  listRunPayslips: (id: string, params: { search?: string; flagged?: boolean; page?: number; limit?: number } = {}) =>
    paged<Payslip>(api.get(`${BASE}/runs/${id}/payslips`, { params: { ...params, flagged: params.flagged ? 'true' : undefined } })),
  computeRun: (id: string) => post<PayRun>(`${BASE}/runs/${id}/compute`, {}, LONG),
  updateRunInputs: (id: string, lines: InputLine[]) => put<PayRun>(`${BASE}/runs/${id}/inputs`, { lines }),
  approveRun: (id: string) => post<PayRun>(`${BASE}/runs/${id}/approve`),
  reopenRun: (id: string) => post<PayRun>(`${BASE}/runs/${id}/reopen`),
  postRun: (id: string) => post<PayRun>(`${BASE}/runs/${id}/post`, {}, LONG),
  reverseRun: (id: string, reason: string) => post<PayRun>(`${BASE}/runs/${id}/reverse`, { reason }, LONG),
  payRun: (id: string, input: PaymentInput) => post<PayRun>(`${BASE}/runs/${id}/pay`, input),
  deleteRun: (id: string) => del(`${BASE}/runs/${id}`),
  exportRun: (id: string, type: ExportType) => data<ExportFile>(api.get(`${BASE}/runs/${id}/export/${type}`, LONG)),

  listPayslips: (params: { year?: number; month?: number; run?: string; employee?: string; status?: PayslipStatus; search?: string; page?: number; limit?: number } = {}) =>
    paged<PayslipSummary>(api.get(`${BASE}/payslips`, { params })),
  getPayslip: (id: string) => data<Payslip>(api.get(`${BASE}/payslips/${id}`)),
  downloadPayslip: (id: string) => blob(`${BASE}/payslips/${id}/pdf`),

  listMyPayslips: (page = 1) => paged<PayslipSummary>(api.get(`${BASE}/my/payslips`, { params: { page } })),
  getMyPayslip: (id: string) => data<Payslip>(api.get(`${BASE}/my/payslips/${id}`)),
  downloadMyPayslip: (id: string) => blob(`${BASE}/my/payslips/${id}/pdf`),

  listAdvances: (params: { status?: AdvanceStatus; employee?: string; search?: string; page?: number; limit?: number } = {}) =>
    paged<SalaryAdvance>(api.get(`${BASE}/advances`, { params })),
  getAdvance: (id: string) => data<SalaryAdvance>(api.get(`${BASE}/advances/${id}`)),
  createAdvance: (input: AdvanceInput & { employee: string }) => post<SalaryAdvance>(`${BASE}/advances`, input),
  updateAdvance: (id: string, input: AdvanceInput) => put<SalaryAdvance>(`${BASE}/advances/${id}`, input),
  disburseAdvance: (id: string, input: { disbursementDate: string; bankReference: string }) =>
    post<SalaryAdvance>(`${BASE}/advances/${id}/disburse`, input),
  cancelAdvance: (id: string, reason: string) => post<SalaryAdvance>(`${BASE}/advances/${id}/cancel`, { reason }),

  listSettlements: (params: { status?: SettlementStatus; search?: string; page?: number; limit?: number } = {}) =>
    paged<Settlement>(api.get(`${BASE}/settlements`, { params })),
  getSettlement: (id: string) => data<Settlement>(api.get(`${BASE}/settlements/${id}`)),
  settlementPrefill: (employee: string, lastWorkingDay: string) =>
    data<SettlementPrefill>(api.get(`${BASE}/settlements/prefill`, { params: { employee, lastWorkingDay } })),
  createSettlement: (input: SettlementInputs & { employee: string; lastWorkingDay: string }) =>
    post<Settlement>(`${BASE}/settlements`, input),
  updateSettlement: (id: string, input: SettlementInputs & { lastWorkingDay: string }) => put<Settlement>(`${BASE}/settlements/${id}`, input),
  approveSettlement: (id: string) => post<Settlement>(`${BASE}/settlements/${id}/approve`),
  reopenSettlement: (id: string) => post<Settlement>(`${BASE}/settlements/${id}/reopen`),
  postSettlement: (id: string) => post<Settlement>(`${BASE}/settlements/${id}/post`, {}, LONG),
  reverseSettlement: (id: string, reason: string) => post<Settlement>(`${BASE}/settlements/${id}/reverse`, { reason }, LONG),
  paySettlement: (id: string, input: PaymentInput) => post<Settlement>(`${BASE}/settlements/${id}/pay`, input),
  cancelSettlement: (id: string, reason: string) => post<Settlement>(`${BASE}/settlements/${id}/cancel`, { reason }),
  downloadSettlement: (id: string) => blob(`${BASE}/settlements/${id}/pdf`),
};

export const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const periodLabel = (year: number, month: number) => `${MONTH_NAMES[month - 1]} ${year}`;

export const formatINR = (value: number | null | undefined) =>
  (Number(value) || 0).toLocaleString('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A stored calendar day (UTC midnight) as "05 Mar 2026". */
export const formatDay = (value?: string | null) =>
  value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';

/** A timestamp in the viewer's zone. */
export const formatDateTime = (value?: string | null) =>
  value ? new Date(value).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

export const scopeLabel = (scope: PayRun['scope']) =>
  scope.type === 'all' ? 'All employees' : `${scope.type === 'department' ? 'Department' : 'Location'}: ${scope.value}`;

export const employeeName = (e?: Pick<EmployeeRef, 'firstName' | 'lastName'> | null) =>
  e ? `${e.firstName || ''} ${e.lastName || ''}`.trim() : '—';

export const errorMessage = (error: unknown, fallback: string): string =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

/** Hands a blob to the browser as a download. */
export const saveBlob = (content: Blob, filename: string) => {
  const url = URL.createObjectURL(content);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const todayKey = () => new Date().toLocaleDateString('en-CA');
