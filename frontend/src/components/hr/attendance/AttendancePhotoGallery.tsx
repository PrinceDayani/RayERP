"use client";

import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { CheckCircle2, Images, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import attendanceAPI, { PhotoCheck, PhotoGalleryDay } from '@/lib/api/hr/attendanceAPI';
import { AttendancePhoto, MAX_SELECTED, PhotoThumb, PhotoViewer, photoLabel } from './photos';

interface Props {
  employees: { _id: string; firstName: string; lastName: string }[];
  // Reviewers can check whose photo a file is
  canCheck: boolean;
}

export const personName = (employee: { firstName: string; lastName: string } | null) =>
  employee ? `${employee.firstName} ${employee.lastName}`.trim() : 'Former employee';

const errorMessage = (error: unknown, fallback: string) =>
  (error as { response?: { data?: { message?: string } } })?.response?.data?.message || fallback;

export default function AttendancePhotoGallery({ employees, canCheck }: Props) {
  const [days, setDays] = useState<PhotoGalleryDay[]>([]);
  const [retentionDays, setRetentionDays] = useState(7);
  const [employee, setEmployee] = useState('all');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [viewing, setViewing] = useState<AttendancePhoto[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [check, setCheck] = useState<PhotoCheck | null>(null);
  const filePicker = useRef<HTMLInputElement>(null);
  // Replies of an earlier filter or refresh are dropped.
  const request = useRef(0);

  const load = useCallback(async (nextPage: number) => {
    const id = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const reply = await attendanceAPI.getPhotoGallery({ page: nextPage, employee: employee === 'all' ? undefined : employee });
      if (id !== request.current) return;
      setDays(current => {
        if (nextPage === 1) return reply.data;
        const known = new Set(current.map(day => day.attendanceId));
        return [...current, ...reply.data.filter(day => !known.has(day.attendanceId))];
      });
      setRetentionDays(reply.retentionDays);
      setPage(nextPage);
      setPages(reply.pagination.pages);
    } catch (err) {
      if (id === request.current) setError(errorMessage(err, 'Failed to load photos'));
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [employee]);

  useEffect(() => {
    setDays([]);
    setSelected(new Set());
    void load(1);
  }, [load]);

  const groups = useMemo(() => {
    const byDate = new Map<string, AttendancePhoto[]>();
    for (const day of days) {
      const list = byDate.get(day.date) ?? [];
      for (const photo of day.photos) {
        list.push({ ...photo, attendanceId: day.attendanceId, name: personName(day.employee), key: `${day.attendanceId}-${photo.photoId ?? photo.kind}` });
      }
      byDate.set(day.date, list);
    }
    return [...byDate.entries()];
  }, [days]);
  const allPhotos = useMemo(() => groups.flatMap(([, photos]) => photos), [groups]);

  const toggle = (keys: string[], on: boolean) => {
    const next = new Set(selected);
    for (const key of keys) {
      if (!on) next.delete(key);
      else if (next.size < MAX_SELECTED) next.add(key);
    }
    if (on && keys.some(key => !next.has(key))) toast({ title: `Select up to ${MAX_SELECTED} photos at a time` });
    setSelected(next);
  };

  const checkFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setChecking(true);
    try {
      setCheck(await attendanceAPI.checkPhoto(file));
    } catch (err) {
      toast({ title: 'Could not check the photo', description: errorMessage(err, 'Please try again'), variant: 'destructive' });
    } finally {
      setChecking(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Attendance Photos</CardTitle>
            <p className="mt-1 text-sm text-muted-foreground">Last {retentionDays} days. Older photos are deleted automatically.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={employee} onValueChange={setEmployee}>
              <SelectTrigger className="w-52" aria-label="Employee"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All employees</SelectItem>
                {employees.map(item => <SelectItem key={item._id} value={item._id}>{personName(item)}</SelectItem>)}
              </SelectContent>
            </Select>
            {canCheck && (
              <>
                <input ref={filePicker} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={checkFile} />
                <Button variant="outline" disabled={checking} onClick={() => filePicker.current?.click()}>
                  {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-2 h-4 w-4" />}
                  Check a photo
                </Button>
              </>
            )}
            <Button variant="outline" size="icon" aria-label="Refresh" disabled={loading} onClick={() => load(1)}>
              <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin')} />
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {selected.size > 0 && (
          <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-background p-3 shadow-sm">
            <span className="mr-auto text-sm font-medium">{selected.size} selected</span>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>Clear</Button>
            <Button size="sm" onClick={() => setViewing(allPhotos.filter(photo => selected.has(photo.key)))}>
              <Images className="mr-2 h-4 w-4" />View and share
            </Button>
          </div>
        )}

        {groups.map(([date, photos]) => {
          const keys = photos.map(photo => photo.key);
          const all = keys.every(key => selected.has(key));
          return (
            <section key={date}>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="font-medium">{format(new Date(date), 'EEEE, dd MMM yyyy')}</h3>
                <Button variant="ghost" size="sm" onClick={() => toggle(keys, !all)}>{all ? 'Clear day' : 'Select day'}</Button>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {photos.map(photo => {
                  const on = selected.has(photo.key);
                  return (
                    <div key={photo.key} className={cn('relative overflow-hidden rounded-lg border', on && 'ring-2 ring-primary')}>
                      <button type="button" className="block w-full text-left focus:outline-none focus:ring-2 focus:ring-inset focus:ring-ring" onClick={() => setViewing([photo])}>
                        <PhotoThumb photo={photo} className="aspect-[3/4] w-full" />
                        <span className="block truncate px-2 pt-1.5 text-sm font-medium">{photo.name}</span>
                        <span className="block truncate px-2 pb-2 text-xs text-muted-foreground">{photoLabel(photo)}, {format(new Date(photo.at), 'hh:mm a')}</span>
                      </button>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        aria-label={`Select ${photo.name}, ${photoLabel(photo)}`}
                        onClick={() => toggle([photo.key], !on)}
                        className={cn('absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white shadow', on ? 'bg-primary text-primary-foreground' : 'bg-black/40')}
                      >
                        {on && <CheckCircle2 className="h-5 w-5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {error ? (
          <div className="py-8 text-center">
            <p className="mb-3 text-destructive">{error}</p>
            <Button variant="outline" onClick={() => load(days.length ? page + 1 : 1)}>Try again</Button>
          </div>
        ) : loading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-label="Loading photos" /></div>
        ) : groups.length === 0 ? (
          <div className="py-10 text-center text-muted-foreground">
            <Images className="mx-auto mb-3 h-12 w-12 opacity-50" />
            <p>No attendance photos in the last {retentionDays} days</p>
          </div>
        ) : page < pages ? (
          <div className="text-center"><Button variant="outline" onClick={() => load(page + 1)}>Load more</Button></div>
        ) : null}
      </CardContent>

      <PhotoViewer photos={viewing} title={viewing?.length === 1 ? `${viewing[0].name}, ${photoLabel(viewing[0]).toLowerCase()}` : `${viewing?.length ?? 0} photos`} onClose={() => setViewing(null)} />

      <Dialog open={!!check} onOpenChange={open => { if (!open) setCheck(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {check?.result === 'original' ? 'Original photo' : check?.result === 'copy' ? 'Changed or re-saved copy' : 'Not recognised'}
            </DialogTitle>
          </DialogHeader>
          {check?.result === 'unknown' ? (
            <p className="text-sm text-muted-foreground">
              No Ray Site mark was found. It may be from another app, from before photos were marked, cropped or shrunk, or belong to someone outside your team.
            </p>
          ) : check && (
            <div className="space-y-3 text-sm">
              <p>
                {check.result === 'original'
                  ? 'This file is exactly as RayERP stored it.'
                  : 'This picture carries the mark of the photo below, but the file is not the stored one. Apps like WhatsApp re-save photos, and an edited photo shows this too, so compare it with the original.'}
              </p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
                <dt className="text-muted-foreground">Employee</dt><dd>{personName(check.employee)}</dd>
                <dt className="text-muted-foreground">Taken for</dt><dd>{check.kind === 'checkin' ? 'Check-in' : 'Check-out'}{check.date ? `, ${format(new Date(check.date), 'dd MMM yyyy')}` : ''}</dd>
                <dt className="text-muted-foreground">Uploaded</dt><dd>{format(new Date(check.uploadedAt), 'dd MMM yyyy, hh:mm a')}</dd>
                <dt className="text-muted-foreground">SHA-256</dt><dd className="break-all font-mono text-xs">{check.hash}</dd>
              </dl>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
