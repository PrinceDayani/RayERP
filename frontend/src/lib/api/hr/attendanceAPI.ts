import api from '../api';
import { unwrapResponse } from '../unwrap';

// A GPS fix sent with a self-service check-in or check-out (shape the field app sends).
export interface AttendanceFix {
  lat: number;
  lng: number;
  accuracy?: number;
}

// A recorded fix. distanceMeters / outsideGeofence are set when the employee's work location has
// a geofence; outside marks are flagged for the approver, not refused.
export interface AttendanceLocation extends AttendanceFix {
  address?: string;
  isMocked: boolean;
  capturedAt: string;
  distanceMeters?: number;
  outsideGeofence?: boolean;
}

export interface PendingAttendance {
  _id: string;
  employee: { _id: string; firstName: string; lastName: string; employeeId: string } | null;
  date: string;
  checkIn: string;
  checkOut?: string;
  status: 'present' | 'absent' | 'late' | 'half-day';
  notes?: string;
  totalHours: number;
  checkInLocation?: AttendanceLocation;
  checkOutLocation?: AttendanceLocation;
  checkInPhoto?: string;
  checkOutPhoto?: string;
  capturedOffline?: boolean;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'auto-approved';
}

export interface Attendance {
  _id: string;
  employee: {
    _id: string;
    firstName: string;
    lastName: string;
    employeeId: string;
  };
  // Set when the day was worked against a project; drives that project's
  // actual man-hours.
  project?: { _id: string; name: string; jobNumber?: string } | string;
  date: string;
  checkIn: string;
  checkOut?: string;
  breakTime: number;
  totalHours: number;
  status: 'present' | 'absent' | 'late' | 'half-day';
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export type PhotoKind = 'checkin' | 'checkout';

// A day in the attendance history, with what is needed to open its photos.
export interface AttendanceHistoryRecord extends Omit<Attendance, 'employee'> {
  employee: Attendance['employee'] | null;
  approvalStatus: 'pending' | 'approved' | 'rejected' | 'auto-approved';
  checkInPhoto?: string;
  checkOutPhoto?: string;
  sitePhotos?: { photoId: string; kind: PhotoKind; uploadedAt: string }[];
}

export interface PageInfo {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

// One attendance day in the photo gallery. photoId is set on extra site photos.
export interface PhotoGalleryDay {
  attendanceId: string;
  employee: Attendance['employee'] | null;
  date: string;
  photos: { kind: PhotoKind; photoId?: string; at: string }[];
}

// original: an untouched copy. copy: recompressed or edited since. unknown: no mark of ours.
export type PhotoCheck =
  | { result: 'unknown' }
  | {
      result: 'original' | 'copy';
      hash: string;
      kind: PhotoKind;
      uploadedAt: string;
      date?: string;
      employee: { firstName: string; lastName: string; employeeId: string } | null;
    };

export interface AttendanceStats {
  totalDays: number;
  presentDays: number;
  lateDays: number;
  halfDays: number;
  totalHours: number;
  averageHours: number;
}

export interface TodayStats {
  totalEmployees: number;
  presentToday: number;
  lateArrivals: number;
  totalHours: number;
  avgHours: number;
  attendanceRecords: Attendance[];
}

export const attendanceAPI = {
  getAll: async (params?: { startDate?: string; endDate?: string; employee?: string; project?: string }) => {
    const response = await api.get('/attendance', { params });
    return unwrapResponse(response.data);
  },

  getById: async (id: string) => {
    const response = await api.get(`/attendance/${id}`);
    return unwrapResponse(response.data);
  },

  // The API requires a location when the record is the caller's own; none for someone else.
  checkIn: async (employee: string, location?: AttendanceFix) => {
    const response = await api.post('/attendance/checkin', { employee, ...(location ? { location } : {}) });
    return response.data;
  },

  checkOut: async (employee: string, location?: AttendanceFix) => {
    const response = await api.post('/attendance/checkout', { employee, ...(location ? { location } : {}) });
    return response.data;
  },

  getPending: async (page = 1): Promise<{ data: PendingAttendance[]; pagination: { page: number; limit: number; total: number } }> => {
    const response = await api.get('/attendance/pending', { params: { page } });
    return { data: response.data.data || [], pagination: response.data.pagination };
  },

  approve: async (id: string, action: 'approve' | 'reject', rejectionReason?: string) => {
    const response = await api.put(`/attendance/${id}/approve`, { action, rejectionReason });
    return response.data;
  },

  getPhoto: async (id: string, kind: 'checkin' | 'checkout'): Promise<Blob> => {
    const response = await api.get(`/attendance/${id}/photo/${kind}`, { responseType: 'blob', timeout: 30000 });
    return response.data;
  },

  getHistory: async (params: {
    startDate: string;
    endDate: string;
    employee?: string;
    page: number;
    limit: number;
  }): Promise<{ data: AttendanceHistoryRecord[]; pagination: PageInfo }> => {
    const response = await api.get('/attendance', { params });
    return { data: response.data.data || [], pagination: response.data.pagination };
  },

  // Photos of the last retentionDays days the caller may see
  getPhotoGallery: async (params: { page: number; employee?: string }): Promise<{
    data: PhotoGalleryDay[];
    retentionDays: number;
    pagination: PageInfo;
  }> => {
    const response = await api.get('/attendance/photos', { params });
    return response.data;
  },

  getPhotoFile: async (photo: { attendanceId: string; kind: PhotoKind; photoId?: string }, thumb = false): Promise<Blob> => {
    const path = photo.photoId ? `site-photos/${photo.photoId}` : `photo/${photo.kind}`;
    const response = await api.get(`/attendance/${photo.attendanceId}/${path}`, {
      params: thumb ? { size: 'thumb' } : undefined,
      responseType: 'blob',
      timeout: 30000
    });
    return response.data;
  },

  checkPhoto: async (file: File): Promise<PhotoCheck> => {
    const body = new FormData();
    body.append('photo', file);
    const response = await api.post('/attendance/photos/check', body, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 60000
    });
    return unwrapResponse(response.data);
  },

  getStats: async (params: { employeeId?: string; month: string; year: string }): Promise<AttendanceStats> => {
    const response = await api.get('/attendance/stats', { params });
    return unwrapResponse(response.data);
  },

  getTodayStats: async () => {
    const response = await api.get('/attendance/today-stats');
    return unwrapResponse(response.data);
  },

  mark: async (data: {
    employee: string;
    date: string;
    status: string;
    checkIn: string;
    checkOut?: string;
    notes?: string;
  }) => {
    const response = await api.post('/attendance/mark', data);
    return response.data;
  },

  markAttendance: async (data: {
    employee: string;
    date: string;
    status: string;
    checkIn: string;
    checkOut?: string;
    notes?: string;
  }) => {
    const response = await api.post('/attendance/mark', data);
    return response.data;
  },

  edit: async (id: string, data: {
    status?: string;
    checkIn?: string;
    checkOut?: string;
    notes?: string;
  }) => {
    const response = await api.put(`/attendance/${id}`, data);
    return unwrapResponse(response.data);
  },

  updateAttendance: async (id: string, data: {
    status?: string;
    checkIn?: string;
    checkOut?: string;
    notes?: string;
  }) => {
    const response = await api.put(`/attendance/${id}`, data);
    return unwrapResponse(response.data);
  },

  deleteAttendance: async (id: string) => {
    const response = await api.delete(`/attendance/${id}`);
    return response.data;
  }
};

export default attendanceAPI;
