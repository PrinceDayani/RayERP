import { 
  ProjectFinanceFilters, 
  ProjectProfitLoss, 
  ProjectTrialBalance, 
  ProjectBalanceSheet, 
  ProjectCashFlow, 
  ProjectLedgerEntry, 
  ProjectJournalEntry
} from '@/types/project-finance.types';
import { unwrapResponse } from './unwrap';
import api from './api';

// Resolves to the response body; an HTTP error becomes an Error carrying the server's message
const request = async (promise: Promise<{ data: any }>) => {
  try {
    return (await promise).data;
  } catch (error: any) {
    if (error?.response) {
      throw new Error(error.response.data?.message || `HTTP error! status: ${error.response.status}`);
    }
    throw error;
  }
};

const dateRangeParams = (filters?: ProjectFinanceFilters) =>
  filters?.dateRange ? { startDate: filters.dateRange.startDate, endDate: filters.dateRange.endDate } : {};

export const projectFinanceApi = {
  // Profit & Loss
  getProfitLoss: async (projectId: string, filters?: ProjectFinanceFilters): Promise<ProjectProfitLoss> =>
    request(api.get('/general-ledger/reports', { params: { reportType: 'profit-loss', ...dateRangeParams(filters) } })),

  // Trial Balance
  getTrialBalance: async (projectId: string, filters?: ProjectFinanceFilters): Promise<ProjectTrialBalance> =>
    request(api.get('/general-ledger/trial-balance', { params: { asOfDate: filters?.dateRange?.endDate || undefined } })),

  // Balance Sheet
  getBalanceSheet: async (projectId: string, filters?: ProjectFinanceFilters): Promise<ProjectBalanceSheet> =>
    request(api.get('/general-ledger/reports', { params: { reportType: 'balance-sheet', ...dateRangeParams(filters) } })),

  // Cash Flow
  getCashFlow: async (projectId: string, filters?: ProjectFinanceFilters): Promise<ProjectCashFlow> =>
    request(api.get('/general-ledger/reports', { params: { reportType: 'cash-flow', ...dateRangeParams(filters) } })),

  // Ledger Entries (includeAll also returns draft entries)
  getLedgerEntries: async (projectId: string, filters?: ProjectFinanceFilters): Promise<ProjectLedgerEntry[]> =>
    unwrapResponse(await request(api.get(`/project-ledger/${projectId}/ledger-entries`, {
      params: { includeAll: 'true', ...dateRangeParams(filters), accountCode: filters?.accountCode || undefined }
    }))),

  // Journal Entries
  getJournalEntries: async (projectId: string, filters?: ProjectFinanceFilters): Promise<ProjectJournalEntry[]> =>
    unwrapResponse(await request(api.get(`/project-ledger/${projectId}/journal-entries`, {
      params: { ...dateRangeParams(filters), status: filters?.status || undefined }
    }))),

  // Create Journal Entry
  createJournalEntry: async (projectId: string, entryData: any): Promise<ProjectJournalEntry> =>
    unwrapResponse(await request(api.post(`/project-ledger/${projectId}/journal-entries`, entryData))),

  // Update Journal Entry
  updateJournalEntry: async (projectId: string, entryId: string, entryData: any): Promise<ProjectJournalEntry> =>
    unwrapResponse(await request(api.put(`/project-ledger/${projectId}/journal-entries/${entryId}`, entryData))),

  // Post Journal Entry
  postJournalEntry: async (projectId: string, entryId: string): Promise<ProjectJournalEntry> =>
    unwrapResponse(await request(api.patch(`/project-ledger/${projectId}/journal-entries/${entryId}/post`))),

  // Delete Journal Entry
  deleteJournalEntry: async (projectId: string, entryId: string): Promise<void> => {
    await request(api.delete(`/project-ledger/${projectId}/journal-entries/${entryId}`));
  }
};
