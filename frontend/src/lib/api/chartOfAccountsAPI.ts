import api from './api';

const BASE_URL = '/chart-of-accounts';

export const chartOfAccountsAPI = {
  getTemplates: async () => {
    const res = await api.get(`${BASE_URL}/templates`);
    return res.data;
  },

  applyTemplate: async (templateId: string) => {
    const res = await api.post(`${BASE_URL}/templates/${templateId}/apply`);
    return res.data;
  },

  createMapping: async (data: any) => {
    const res = await api.post(`${BASE_URL}/mappings`, data);
    return res.data;
  },

  getMappings: async (externalSystem?: string) => {
    const res = await api.get(`${BASE_URL}/mappings`, { params: externalSystem ? { externalSystem } : undefined });
    return res.data;
  },

  setOpeningBalance: async (data: any) => {
    const res = await api.post(`${BASE_URL}/opening-balances`, data);
    return res.data;
  },

  getOpeningBalances: async (fiscalYear?: string) => {
    const res = await api.get(`${BASE_URL}/opening-balances`, { params: fiscalYear ? { fiscalYear } : undefined });
    return res.data;
  },

  bulkImport: async (accounts: any[]) => {
    const res = await api.post(`${BASE_URL}/bulk-import`, { accounts });
    return res.data;
  },

  exportCSV: async (): Promise<Blob> => {
    const res = await api.get(`${BASE_URL}/export`, { responseType: 'blob' });
    return res.data;
  },

  setRestriction: async (accountId: string, data: any) => {
    const res = await api.put(`${BASE_URL}/${accountId}/restriction`, data);
    return res.data;
  },

  getConsolidation: async (accountIds: string[], startDate?: string, endDate?: string) => {
    const params: Record<string, string> = { accountIds: accountIds.join(',') };
    if (startDate) params.startDate = startDate;
    if (endDate) params.endDate = endDate;
    const res = await api.get(`${BASE_URL}/consolidation`, { params });
    return res.data;
  },

  updateReconciliation: async (accountId: string, data: any) => {
    const res = await api.put(`${BASE_URL}/${accountId}/reconciliation`, data);
    return res.data;
  },

  getReconciliationReport: async () => {
    const res = await api.get(`${BASE_URL}/reconciliation`);
    return res.data;
  }
};
