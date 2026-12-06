import api from '../api';

// Resolves to the JSON body for any HTTP status; callers check `success` on it themselves
const body = async (request: Promise<{ data: any }>) => {
  try {
    return (await request).data;
  } catch (error: any) {
    if (error?.response) return error.response.data;
    throw error;
  }
};

export const reportingApi = {
  getBalanceSheet: async (asOfDate?: string, compareDate?: string, additionalParams?: Record<string, string>) =>
    body(api.get('/financial-reports/balance-sheet', { params: { asOfDate, compareDate, ...additionalParams } })),
  getProfitLoss: async (startDate?: string, endDate?: string) =>
    body(api.get('/financial-reports/profit-loss', { params: { startDate, endDate } })),
  getCashFlow: async (startDate?: string, endDate?: string) =>
    body(api.get('/financial-reports/cash-flow', { params: { startDate, endDate } })),
  exportReport: async (reportType: string, format: string, startDate?: string, endDate?: string, asOfDate?: string) => {
    const isFile = format === 'csv' || format === 'pdf';
    const res = await api.get('/financial-reports/export', {
      params: { reportType, format, startDate, endDate, asOfDate },
      ...(isFile && { responseType: 'blob' as const })
    });
    return res.data;
  },
  getComparative: async (reportType: string, period1Start: string, period1End: string, period2Start: string, period2End: string) =>
    body(api.get('/financial-reports/comparative', { params: { reportType, period1Start, period1End, period2Start, period2End } })),
  getAccountTransactions: async (accountId: string, startDate?: string, endDate?: string) =>
    body(api.get(`/financial-reports/account-transactions/${accountId}`, { params: { startDate, endDate } }))
};

export const bankReconciliationApi = {
  uploadStatement: async (data: any) =>
    body(api.post('/bank-reconciliation/statements', data)),
  getStatements: async (accountId?: string) =>
    body(api.get('/bank-reconciliation/statements', { params: { accountId } })),
  startReconciliation: async (statementId: string) =>
    body(api.post(`/bank-reconciliation/statements/${statementId}/reconcile`)),
  completeReconciliation: async (id: string, adjustments: any[]) =>
    body(api.put(`/bank-reconciliation/reconciliations/${id}/complete`, { adjustments })),
  getReconciliations: async (accountId?: string, status?: string) =>
    body(api.get('/bank-reconciliation/reconciliations', { params: { accountId, status } })),
  bulkMatch: async (reconciliationId: string, matches: any[]) =>
    body(api.post('/bank-reconciliation/reconciliations/bulk-match', { reconciliationId, matches })),
  getOutstandingItems: async (accountId: string) =>
    body(api.get(`/bank-reconciliation/reconciliations/outstanding/${accountId}`))
};
