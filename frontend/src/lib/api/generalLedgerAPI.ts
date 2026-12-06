import api from './api';

const BASE_URL = '/general-ledger';

// Types
export interface Account {
  _id: string;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  balance: number;
  isActive: boolean;
  isGroup: boolean;
  parentId?: string;
  level: number;
  description?: string;
  children?: Account[];
  openingBalance?: number;
  subType?: string;
  category?: string;
  currency?: string;
  allowCostCenter?: boolean;
  enableBillTracking?: boolean;
  enableInterest?: boolean;
  interestRate?: number;
  budgetAmount?: number;
}

export interface JournalLine {
  accountId: string | any;
  debit: number;
  credit: number;
  description: string;
  costCenter?: string;
  departmentId?: string;
  projectId?: string;
  billReference?: string;
  billAmount?: number;
  billDate?: string;
}

export interface JournalEntry {
  _id: string;
  entryNumber: string;
  voucherType: 'journal' | 'payment' | 'receipt' | 'sales' | 'purchase';
  date: string;
  reference?: string;
  description: string;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
  isPosted: boolean;
  currency?: string;
  exchangeRate?: number;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TrialBalance {
  accounts: any[];
  totals: { debits: number; credits: number; balanced: boolean };
  asOfDate: string;
}

export interface CostCenter {
  _id: string;
  code: string;
  name: string;
  description?: string;
  departmentId?: string;
  projectId?: string;
  isActive: boolean;
}

export interface Currency {
  _id: string;
  code: string;
  name: string;
  symbol: string;
  isBaseCurrency: boolean;
}

export interface BillDetail {
  _id: string;
  accountId: string;
  billReference: string;
  billDate: string;
  billAmount: number;
  paidAmount: number;
  balanceAmount: number;
  dueDate?: string;
  status: 'pending' | 'partial' | 'paid';
}

export interface InterestCalculation {
  accountId: string;
  fromDate: string;
  toDate: string;
  principal: number;
  rate: number;
  days: number;
  interest: number;
}

export interface GLBudget {
  _id: string;
  accountId: string;
  fiscalYear: string;
  budgetAmount: number;
  actualAmount: number;
  variance: number;
  utilizationPercent: number;
}



// Groups
export const getGroups = async () => {
  const { data } = await api.get(`${BASE_URL}/groups`);
  return data;
};

export const getGroupById = async (id: string) => {
  const { data } = await api.get(`${BASE_URL}/groups/${id}`);
  return data;
};

export const createGroup = async (group: any) => {
  const { data } = await api.post(`${BASE_URL}/groups`, group);
  return data;
};

export const updateGroup = async (id: string, group: any) => {
  const { data } = await api.put(`${BASE_URL}/groups/${id}`, group);
  return data;
};

export const deleteGroup = async (id: string) => {
  await api.delete(`${BASE_URL}/groups/${id}`);
};

// Sub-Groups
export const getSubGroups = async (groupId?: string) => {
  const params = groupId ? { groupId } : {};
  const { data } = await api.get(`${BASE_URL}/sub-groups`, { params });
  return data;
};

export const getSubGroupById = async (id: string) => {
  const { data } = await api.get(`${BASE_URL}/sub-groups/${id}`);
  return data;
};

export const createSubGroup = async (subGroup: any) => {
  const { data } = await api.post(`${BASE_URL}/sub-groups`, subGroup);
  return data;
};

export const updateSubGroup = async (id: string, subGroup: any) => {
  const { data } = await api.put(`${BASE_URL}/sub-groups/${id}`, subGroup);
  return data;
};

export const deleteSubGroup = async (id: string) => {
  await api.delete(`${BASE_URL}/sub-groups/${id}`);
};

// Ledgers
export const getLedgers = async (subGroupId?: string, search?: string) => {
  const params: any = {};
  if (subGroupId) params.subGroupId = subGroupId;
  if (search) params.search = search;
  const { data } = await api.get(`${BASE_URL}/ledgers`, { params });
  return data;
};

export const getLedgerById = async (id: string, params?: any) => {
  const { data } = await api.get(`${BASE_URL}/ledgers/${id}`, { params });
  return data;
};

export const createLedger = async (ledger: any) => {
  const { data } = await api.post(`${BASE_URL}/ledgers`, ledger);
  return data;
};

export const updateLedger = async (id: string, ledger: any) => {
  const { data } = await api.put(`${BASE_URL}/ledgers/${id}`, ledger);
  return data;
};

export const deleteLedger = async (id: string) => {
  await api.delete(`${BASE_URL}/ledgers/${id}`);
};

// Hierarchy
export const getAccountHierarchy = async () => {
  const { data } = await api.get(`${BASE_URL}/hierarchy`);
  return data;
};

// Journal Entries
export const getJournalEntries = async (params?: { startDate?: string; endDate?: string; limit?: number; page?: number }) => {
  const { data } = await api.get(`${BASE_URL}/journal-entries`, { params });
  return data;
};

export const getJournalEntry = async (id: string) => {
  const { data } = await api.get(`${BASE_URL}/journal-entries/${id}`);
  return data;
};

export const createJournalEntry = async (entry: any) => {
  const { data } = await api.post(`${BASE_URL}/journal-entries`, entry);
  return data;
};

export const updateJournalEntry = async (id: string, entry: any) => {
  const { data } = await api.put(`${BASE_URL}/journal-entries/${id}`, entry);
  return data;
};

export const postJournalEntry = async (id: string) => {
  const { data } = await api.post(`${BASE_URL}/journal-entries/${id}/post`, {});
  return data;
};

export const deleteJournalEntry = async (id: string) => {
  await api.delete(`${BASE_URL}/journal-entries/${id}`);
};

// Reports
export const getTrialBalance = async (asOfDate?: string) => {
  const params = asOfDate ? { asOfDate } : {};
  const { data } = await api.get(`${BASE_URL}/trial-balance`, { params });
  return data;
};

export const getAccountLedger = async (accountId: string, startDate?: string, endDate?: string, limit?: number) => {
  const params: any = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  if (limit) params.limit = limit;
  const { data } = await api.get(`${BASE_URL}/accounts/${accountId}/ledger`, { params });
  return data;
};

export const getFinancialReports = async (reportType: string, params?: any) => {
  const { data } = await api.get(`${BASE_URL}/reports`, { params: { reportType, ...params } });
  return data;
};

// Accounts (unified interface for groups and ledgers)
export const getAccounts = async (params?: any) => {
  const { data } = await api.get(`${BASE_URL}/accounts`, { params });
  return data;
};

export const createAccount = async (account: any) => {
  const { data } = await api.post(`${BASE_URL}/accounts`, account);
  return data;
};

export const updateAccount = async (id: string, account: any) => {
  const { data } = await api.put(`${BASE_URL}/accounts/${id}`, account);
  return data;
};

export const deleteAccount = async (id: string) => {
  await api.delete(`${BASE_URL}/accounts/${id}`);
};

// Voucher Types
export const getVouchersByType = async (voucherType: string, params?: any) => {
  const { data } = await api.get(`${BASE_URL}/vouchers/${voucherType}`, { params });
  return data;
};

// Multi-Currency
export const getCurrencies = async () => {
  const { data } = await api.get(`${BASE_URL}/currencies`);
  return data;
};

export const getExchangeRate = async (fromCurrency: string, toCurrency: string, date?: string) => {
  const params = date ? { fromCurrency, toCurrency, date } : { fromCurrency, toCurrency };
  const { data } = await api.get(`${BASE_URL}/exchange-rates`, { params });
  return data;
};

export const updateExchangeRate = async (rateData: any) => {
  const { data } = await api.post(`${BASE_URL}/exchange-rates`, rateData);
  return data;
};

export const createCurrency = async (currency: any) => {
  const { data } = await api.post(`${BASE_URL}/currencies`, currency);
  return data;
};

export const updateCurrency = async (id: string, currency: any) => {
  const { data } = await api.put(`${BASE_URL}/currencies/${id}`, currency);
  return data;
};

export const deleteCurrency = async (id: string) => {
  await api.delete(`${BASE_URL}/currencies/${id}`);
};

// Cost Centers
export const getCostCenters = async () => {
  const { data } = await api.get(`${BASE_URL}/cost-centers`);
  return data;
};

export const createCostCenter = async (costCenter: any) => {
  const { data } = await api.post(`${BASE_URL}/cost-centers`, costCenter);
  return data;
};

export const updateCostCenter = async (id: string, costCenter: any) => {
  const { data } = await api.put(`${BASE_URL}/cost-centers/${id}`, costCenter);
  return data;
};

export const deleteCostCenter = async (id: string) => {
  await api.delete(`${BASE_URL}/cost-centers/${id}`);
};

export const getCostCenterReport = async (costCenterId: string, startDate?: string, endDate?: string) => {
  const params: any = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const { data } = await api.get(`${BASE_URL}/cost-centers/${costCenterId}/report`, { params });
  return data;
};

// Bill-wise Details
export const getBillDetails = async (accountId: string, status?: string) => {
  const params = status ? { status } : {};
  const { data } = await api.get(`${BASE_URL}/accounts/${accountId}/bills`, { params });
  return data;
};

export const createBillDetail = async (billData: any) => {
  const { data } = await api.post(`${BASE_URL}/bills`, billData);
  return data;
};

export const updateBillPayment = async (billId: string, paymentData: any) => {
  const { data } = await api.put(`${BASE_URL}/bills/${billId}/payment`, paymentData);
  return data;
};

export const updateBillDetail = async (billId: string, billData: any) => {
  const { data } = await api.put(`${BASE_URL}/bills/${billId}`, billData);
  return data;
};

export const deleteBillDetail = async (billId: string) => {
  await api.delete(`${BASE_URL}/bills/${billId}`);
};

export const getBillStatement = async (accountId: string, startDate?: string, endDate?: string) => {
  const params: any = {};
  if (startDate) params.startDate = startDate;
  if (endDate) params.endDate = endDate;
  const { data } = await api.get(`${BASE_URL}/accounts/${accountId}/bill-statement`, { params });
  return data;
};

// Interest Calculations
export const calculateInterest = async (accountId: string, fromDate: string, toDate: string) => {
  const { data } = await api.post(`${BASE_URL}/accounts/${accountId}/calculate-interest`, { fromDate, toDate });
  return data;
};

export const postInterestEntry = async (accountId: string, interestData: any) => {
  const { data } = await api.post(`${BASE_URL}/accounts/${accountId}/post-interest`, interestData);
  return data;
};

export const getInterestReport = async (accountId: string, fiscalYear?: string) => {
  const params = fiscalYear ? { fiscalYear } : {};
  const { data } = await api.get(`${BASE_URL}/accounts/${accountId}/interest-report`, { params });
  return data;
};

// GL Budgets
export const getGLBudgets = async (fiscalYear?: string) => {
  const params = fiscalYear ? { fiscalYear } : {};
  const { data } = await api.get(`${BASE_URL}/budgets`, { params });
  return data;
};

export const createGLBudget = async (budgetData: any) => {
  const { data } = await api.post(`${BASE_URL}/budgets`, budgetData);
  return data;
};

export const updateGLBudget = async (id: string, budgetData: any) => {
  const { data } = await api.put(`${BASE_URL}/budgets/${id}`, budgetData);
  return data;
};

export const deleteGLBudget = async (id: string) => {
  await api.delete(`${BASE_URL}/budgets/${id}`);
};

export const getBudgetVarianceReport = async (fiscalYear: string) => {
  const { data } = await api.get(`${BASE_URL}/budgets/variance-report`, { params: { fiscalYear } });
  return data;
};

export const getAccountBudgetStatus = async (accountId: string, fiscalYear: string) => {
  const { data } = await api.get(`${BASE_URL}/accounts/${accountId}/budget-status`, { params: { fiscalYear } });
  return data;
};

// Audit Trail
export const getAuditLogs = async (params?: any) => {
  const { data } = await api.get(`${BASE_URL}/audit-logs`, { params });
  return data;
};

// Advanced Reports
export const getCashFlowReport = async (startDate?: string, endDate?: string) => {
  const { data } = await api.get(`${BASE_URL}/reports/cash-flow`, { params: { startDate, endDate } });
  return data;
};

export const getFundsFlowReport = async (startDate?: string, endDate?: string) => {
  const { data } = await api.get(`${BASE_URL}/reports/funds-flow`, { params: { startDate, endDate } });
  return data;
};

export const getRatioAnalysis = async (asOfDate?: string) => {
  const { data } = await api.get(`${BASE_URL}/reports/ratio-analysis`, { params: { asOfDate } });
  return data;
};

// Import/Export
export const exportData = async (type: string, format?: string, startDate?: string, endDate?: string) => {
  const { data } = await api.get(`${BASE_URL}/export`, { params: { type, format, startDate, endDate } });
  return data;
};

export const importData = async (type: string, data: any[]) => {
  const response = await api.post(`${BASE_URL}/import`, { type, data });
  return response.data;
};

// Scenario Management
export const getScenarios = async () => {
  const { data } = await api.get(`${BASE_URL}/scenarios`);
  return data;
};

export const createScenario = async (scenario: any) => {
  const { data } = await api.post(`${BASE_URL}/scenarios`, scenario);
  return data;
};

export const updateScenario = async (id: string, scenario: any) => {
  const { data } = await api.put(`${BASE_URL}/scenarios/${id}`, scenario);
  return data;
};

export const deleteScenario = async (id: string) => {
  await api.delete(`${BASE_URL}/scenarios/${id}`);
};

export const applyScenario = async (id: string) => {
  const { data } = await api.post(`${BASE_URL}/scenarios/${id}/apply`, {});
  return data;
};

// Batch Operations
export const batchPostEntries = async (entryIds: string[]) => {
  const { data } = await api.post(`${BASE_URL}/batch/post`, { entryIds });
  return data;
};

export const batchDeleteEntries = async (entryIds: string[]) => {
  const { data } = await api.post(`${BASE_URL}/batch/delete`, { entryIds });
  return data;
};

// Export as namespace
export const generalLedgerAPI = {
  getGroups,
  getGroupById,
  createGroup,
  updateGroup,
  deleteGroup,
  getSubGroups,
  getSubGroupById,
  createSubGroup,
  updateSubGroup,
  deleteSubGroup,
  getLedgers,
  getLedgerById,
  createLedger,
  updateLedger,
  deleteLedger,
  getAccountHierarchy,
  getJournalEntries,
  getJournalEntry,
  createJournalEntry,
  updateJournalEntry,
  postJournalEntry,
  deleteJournalEntry,
  getTrialBalance,
  getAccountLedger,
  getFinancialReports,
  getAccounts,
  createAccount,
  updateAccount,
  deleteAccount,
  getVouchersByType,
  getCurrencies,
  createCurrency,
  updateCurrency,
  deleteCurrency,
  getExchangeRate,
  updateExchangeRate,
  getCostCenters,
  createCostCenter,
  updateCostCenter,
  deleteCostCenter,
  getCostCenterReport,
  getBillDetails,
  createBillDetail,
  updateBillDetail,
  deleteBillDetail,
  updateBillPayment,
  getBillStatement,
  calculateInterest,
  postInterestEntry,
  getInterestReport,
  getGLBudgets,
  createGLBudget,
  updateGLBudget,
  deleteGLBudget,
  getBudgetVarianceReport,
  getAccountBudgetStatus,
  getAuditLogs,
  getCashFlowReport,
  getFundsFlowReport,
  getRatioAnalysis,
  exportData,
  importData,
  getScenarios,
  createScenario,
  updateScenario,
  deleteScenario,
  applyScenario,
  batchPostEntries,
  batchDeleteEntries
};
