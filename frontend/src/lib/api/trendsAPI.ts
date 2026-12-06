import api from './api';

export interface TrendData {
  value: number;
  direction: 'up' | 'down';
}

export interface TrendsResponse {
  employees: TrendData;
  projects: TrendData;
  tasks: TrendData;
  revenue: TrendData;
  expenses: TrendData;
  profit: TrendData;
}

const trendsAPI = {
  getTrends: async (): Promise<TrendsResponse | null> => {
    try {
      const response = await api.get('/dashboard/trends');
      return response.data.data;
    } catch (error) {
      console.error('Error fetching trends:', error);
      return null;
    }
  }
};

export { trendsAPI };
export default trendsAPI;