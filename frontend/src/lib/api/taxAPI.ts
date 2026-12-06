import api from './api';

export interface TaxRecord {
  _id: string;
  type: 'GST' | 'VAT' | 'TDS' | 'Income Tax' | 'Sales Tax';
  amount: number;
  rate: number;
  status: 'Pending' | 'Filed' | 'Paid' | 'Overdue';
  dueDate: string;
  period: string;
  description: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaxRecord {
  type: 'GST' | 'VAT' | 'TDS' | 'Income Tax' | 'Sales Tax';
  amount: number;
  rate: number;
  period: string;
  description: string;
  dueDate: string;
}

export const taxAPI = {
  // Get all tax records
  getTaxRecords: async (params?: {
    type?: string;
    status?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => {
    const response = await api.get('/tax-management', { params });
    return response.data;
  },

  // Get single tax record
  getTaxRecord: async (id: string) => {
    const response = await api.get(`/tax-management/${id}`);
    return response.data;
  },

  // Create tax record
  createTaxRecord: async (data: CreateTaxRecord) => {
    const response = await api.post('/tax-management', data);
    return response.data;
  },

  // Update tax record
  updateTaxRecord: async (id: string, data: Partial<CreateTaxRecord>) => {
    const response = await api.put(`/tax-management/${id}`, data);
    return response.data;
  },

  // Delete tax record
  deleteTaxRecord: async (id: string) => {
    const response = await api.delete(`/tax-management/${id}`);
    return response.data;
  },

  // Get tax statistics
  getTaxStats: async () => {
    const response = await api.get('/tax-management/stats');
    return response.data;
  },

  // Get tax liabilities
  getTaxLiabilities: async () => {
    const response = await api.get('/tax-management/liabilities');
    return response.data;
  },

  // Calculate TDS
  calculateTDS: async (amount: number, rate: number) => {
    const response = await api.post('/tax-management/calculate-tds', { amount, rate });
    return response.data;
  },

  // Calculate income tax
  calculateIncomeTax: async (income: number, deductions?: number) => {
    const response = await api.post('/tax-management/calculate-income-tax', { income, deductions });
    return response.data;
  }
};
