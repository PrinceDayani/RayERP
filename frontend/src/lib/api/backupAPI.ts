import api from './api';

// Backups are gzipped JSON-lines dumps of the database (.jsonl.gz) kept on the server's backup
// volume. Downloading and restoring are Root only; listing needs backups.view, schedules
// backups.manage.

export type BackupRunType = 'manual' | 'scheduled' | 'pre-restore' | 'restore';

export interface BackupFile {
  fileName: string;
  size: number;
  createdAt: string;
  backupId: string | null;
  type: BackupRunType | null;
  checksum: string | null;
}

export interface BackupLog {
  _id: string;
  backupId: string;
  type: BackupRunType;
  backupType: 'database' | 'files' | 'full' | 'incremental';
  status: 'pending' | 'in-progress' | 'success' | 'failed';
  size: number;
  duration: number;
  startTime: string;
  endTime?: string;
  isHealthy: boolean;
  createdBy?: { name?: string; email?: string };
  modules: string[];
  errorMessage?: string;
  fileName?: string;
  collections: { name: string; count: number }[];
}

export type BackupFrequency = 'daily' | 'weekly' | 'monthly';

export interface BackupSchedule {
  _id: string;
  name: string;
  description?: string;
  frequency: BackupFrequency;
  time: string;
  dayOfWeek?: number;
  dayOfMonth?: number;
  backupType: 'database' | 'full';
  isActive: boolean;
  lastRun?: string;
  nextRun: string;
}

// Only these fields change when a scheduled backup runs; encryption and non-local storage are refused.
export interface BackupScheduleInput {
  name: string;
  description?: string;
  frequency: BackupFrequency;
  time: string;
  dayOfWeek?: number;
  dayOfMonth?: number;
  backupType: 'database' | 'full';
  isActive?: boolean;
}

export interface ManualBackupResult {
  success: boolean;
  timestamp: string;
  backup: { backupId: string; fileName: string; size: number; durationMs: number; collections: number };
}

export interface RestoreResult {
  restoreId: string;
  sourceDatabase: string;
  sourceCreatedAt: string;
  preRestoreBackup: string;
  restored: Record<string, number>;
  rootRoleDocumentsSkipped: number;
  durationMs: number;
}

export type RestoreSource = { file: File } | { backupId: string } | { fileName: string };

const LONG_TIMEOUT = 10 * 60 * 1000;

// Saves a downloaded blob under the given name.
export const saveBlob = (blob: Blob, fileName: string) => {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};

// The server's message from a failed request, including blob responses.
export const backupErrorMessage = async (error: any, fallback: string): Promise<string> => {
  const body = error?.response?.data;
  if (body instanceof Blob) {
    try {
      return JSON.parse(await body.text()).message || fallback;
    } catch {
      return fallback;
    }
  }
  return body?.message || error?.message || fallback;
};

// Runs a backup now and returns the file (Root only). The server names the file; this name
// follows the same .jsonl.gz form.
export const downloadSystemBackup = async (): Promise<Blob> => {
  const response = await api.get('/backup/download', { responseType: 'blob', timeout: LONG_TIMEOUT });
  return response.data;
};

export const backupAPI = {
  downloadSystemBackup,

  // Runs a backup now and keeps it on the server (system.manage).
  runManualBackup: async (): Promise<ManualBackupResult> => {
    const response = await api.post('/admin/backup/manual', {}, { timeout: LONG_TIMEOUT });
    return response.data;
  },

  listFiles: async (): Promise<{ retentionDays: number; backups: BackupFile[] }> => {
    const response = await api.get('/backup/files');
    return response.data.data;
  },

  downloadFile: async (fileName: string): Promise<Blob> => {
    const response = await api.get(`/backup/files/${encodeURIComponent(fileName)}`, { responseType: 'blob', timeout: LONG_TIMEOUT });
    return response.data;
  },

  downloadById: async (backupId: string): Promise<Blob> => {
    const response = await api.get(`/backup/download/${encodeURIComponent(backupId)}`, { responseType: 'blob', timeout: LONG_TIMEOUT });
    return response.data;
  },

  getLogs: async (page = 1, limit = 10): Promise<{ logs: BackupLog[]; pagination: { page: number; limit: number; total: number; pages: number } }> => {
    const response = await api.get('/backup/logs', { params: { page, limit } });
    return { logs: response.data.logs || [], pagination: response.data.pagination };
  },

  verify: async (backupId: string): Promise<{ message: string; isHealthy: boolean }> => {
    const response = await api.get(`/backup/verify/${encodeURIComponent(backupId)}`, { timeout: LONG_TIMEOUT });
    return response.data;
  },

  getSchedules: async (): Promise<BackupSchedule[]> => {
    const response = await api.get('/backup/schedules');
    return response.data.schedules || [];
  },

  createSchedule: async (schedule: BackupScheduleInput) => {
    const response = await api.post('/backup/schedules', schedule);
    return response.data;
  },

  updateSchedule: async (id: string, schedule: Partial<BackupScheduleInput>) => {
    const response = await api.put(`/backup/schedules/${id}`, schedule);
    return response.data;
  },

  deleteSchedule: async (id: string) => {
    const response = await api.delete(`/backup/schedules/${id}`);
    return response.data;
  },

  // Root only. confirm must equal the live database name; collections is optional.
  restore: async (source: RestoreSource, confirm: string, collections?: string): Promise<{ message: string; data: RestoreResult }> => {
    if ('file' in source) {
      const form = new FormData();
      form.append('backupFile', source.file);
      form.append('confirm', confirm);
      if (collections) form.append('collections', collections);
      const response = await api.post('/backup/restore', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: LONG_TIMEOUT
      });
      return response.data;
    }
    const response = await api.post('/backup/restore', { ...source, confirm, ...(collections ? { collections } : {}) }, { timeout: LONG_TIMEOUT });
    return response.data;
  }
};

export default backupAPI;
