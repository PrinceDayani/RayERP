"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { format, subDays } from 'date-fns';
import { Camera, History, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import attendanceAPI, { AttendanceHistoryRecord, PageInfo } from '@/lib/api/hr/attendanceAPI';
import { personName } from './AttendancePhotoGallery';
import { AttendancePhoto, PhotoViewer } from './photos';

const PAGE_SIZE = 50;

interface Props {
  employees: { _id: string; firstName: string; lastName: string }[];
  statusColor: (status: string) => string;
}

const photosOf = (record: AttendanceHistoryRecord): AttendancePhoto[] => {
  const base = { attendanceId: record._id, name: personName(record.employee) };
  return [
    ...(record.checkInPhoto ? [{ ...base, key: 'checkin', kind: 'checkin' as const, at: record.checkIn }] : []),
    ...(record.sitePhotos ?? []).map(photo => ({ ...base, key: photo.photoId, kind: photo.kind, photoId: photo.photoId, at: photo.uploadedAt })),
    ...(record.checkOutPhoto ? [{ ...base, key: 'checkout', kind: 'checkout' as const, at: record.checkOut ?? record.checkIn }] : [])
  ];
};

export default function AttendanceHistory({ employees, statusColor }: Props) {
  const [from, setFrom] = useState(() => format(subDays(new Date(), 29), 'yyyy-MM-dd'));
  const [to, setTo] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [employee, setEmployee] = useState('all');
  const [page, setPage] = useState(1);
  const [records, setRecords] = useState<AttendanceHistoryRecord[]>([]);
  const [info, setInfo] = useState<PageInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ photos: AttendancePhoto[]; title: string } | null>(null);
  // Replies of an earlier filter or page are dropped.
  const request = useRef(0);

  const load = useCallback(async () => {
    const id = ++request.current;
    if (!from || !to || to < from) {
      setRecords([]);
      setInfo(null);
      setLoading(false);
      setError('Choose a start date on or before the end date');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const reply = await attendanceAPI.getHistory({ startDate: from, endDate: to, employee: employee === 'all' ? undefined : employee, page, limit: PAGE_SIZE });
      if (id !== request.current) return;
      setRecords(reply.data);
      setInfo(reply.pagination);
    } catch (err) {
      if (id !== request.current) return;
      setRecords([]);
      setInfo(null);
      setError((err as { response?: { data?: { message?: string } } })?.response?.data?.message || 'Failed to load attendance history');
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [from, to, employee, page]);

  useEffect(() => { void load(); }, [load]);

  const time = (value?: string) => (value ? format(new Date(value), 'hh:mm a') : '-');

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <CardTitle>Attendance History</CardTitle>
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Label htmlFor="history-from">From</Label>
              <Input id="history-from" type="date" value={from} max={to} onChange={event => { setFrom(event.target.value); setPage(1); }} />
            </div>
            <div>
              <Label htmlFor="history-to">To</Label>
              <Input id="history-to" type="date" value={to} min={from} onChange={event => { setTo(event.target.value); setPage(1); }} />
            </div>
            <Select value={employee} onValueChange={value => { setEmployee(value); setPage(1); }}>
              <SelectTrigger className="w-52" aria-label="Employee"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All employees</SelectItem>
                {employees.map(item => <SelectItem key={item._id} value={item._id}>{personName(item)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <div className="py-8 text-center">
            <p className="mb-3 text-destructive">{error}</p>
            <Button variant="outline" onClick={load}>Try again</Button>
          </div>
        ) : loading && records.length === 0 ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading history" /></div>
        ) : records.length === 0 ? (
          <div className="py-10 text-center text-muted-foreground">
            <History className="mx-auto mb-3 h-12 w-12 opacity-50" />
            <p>No attendance in this period</p>
          </div>
        ) : (
          <div className={loading ? 'opacity-60' : undefined}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b text-left text-muted-foreground">
                  <tr>
                    {['Date', 'Employee', 'Check-in', 'Check-out', 'Hours', 'Status', 'Approval', 'Photos'].map(name => <th key={name} className="p-3 font-medium">{name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {records.map(record => {
                    const photos = photosOf(record);
                    const day = format(new Date(record.date), 'dd MMM yyyy');
                    return (
                      <tr key={record._id} className="border-b last:border-0">
                        <td className="whitespace-nowrap p-3">{day}</td>
                        <td className="p-3">
                          <div className="font-medium">{personName(record.employee)}</div>
                          <div className="text-xs text-muted-foreground">{record.employee?.employeeId}</div>
                        </td>
                        <td className="whitespace-nowrap p-3">{time(record.checkIn)}</td>
                        <td className="whitespace-nowrap p-3">{time(record.checkOut)}</td>
                        <td className="p-3">{(record.totalHours ?? 0).toFixed(1)}</td>
                        <td className="p-3"><Badge className={statusColor(record.status)}>{record.status}</Badge></td>
                        <td className="p-3 capitalize">{record.approvalStatus === 'auto-approved' ? 'approved' : record.approvalStatus}</td>
                        <td className="p-3">
                          {photos.length > 0 ? (
                            <Button size="sm" variant="outline" onClick={() => setViewing({ photos, title: `${personName(record.employee)}, ${day}` })}>
                              <Camera className="mr-1 h-4 w-4" />{photos.length}
                            </Button>
                          ) : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {info && info.pages > 1 && (
              <div className="mt-4 flex items-center justify-end gap-3 text-sm">
                <span className="text-muted-foreground">Page {info.page} of {info.pages} ({info.total} days)</span>
                <Button size="sm" variant="outline" disabled={loading || page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button size="sm" variant="outline" disabled={loading || page >= info.pages} onClick={() => setPage(page + 1)}>Next</Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
      <PhotoViewer photos={viewing?.photos ?? null} title={viewing?.title ?? ''} onClose={() => setViewing(null)} />
    </Card>
  );
}
