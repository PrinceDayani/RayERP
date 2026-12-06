import api from '@/lib/api/api';

export const analyticsApi = {
  getInvoiceAnalytics: async () => {
    const response = await api.get('/finance/invoices/analytics');
    return response.data;
  }
};
