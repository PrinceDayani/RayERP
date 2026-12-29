"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { ChevronLeft, ChevronRight, Download, Grid2x2, ImageOff, Loader2, Share2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from '@/components/ui/use-toast';
import { cn } from '@/lib/utils';
import attendanceAPI, { PhotoKind } from '@/lib/api/hr/attendanceAPI';

export interface AttendancePhoto {
  key: string;
  attendanceId: string;
  kind: PhotoKind;
  photoId?: string;
  at: string;
  name: string;
}

/** Most photos opened or shared together. */
export const MAX_SELECTED = 30;

export const photoLabel = (photo: AttendancePhoto) =>
  photo.photoId ? 'Site photo' : photo.kind === 'checkin' ? 'Check-in' : 'Check-out';

const fileName = (photo: AttendancePhoto) => {
  const who = photo.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'employee';
  const what = photoLabel(photo).toLowerCase().replace(' ', '-');
  return `${who}_${what}_${format(new Date(photo.at), 'yyyyMMdd_HHmmss')}.jpg`;
};

/** Small copy of a photo, fetched with the user's session once it scrolls into view. */
export function PhotoThumb({ photo, className }: { photo: AttendancePhoto; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { attendanceId, kind, photoId } = photo;

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let closed = false;
    let objectUrl: string | null = null;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      attendanceAPI.getPhotoFile({ attendanceId, kind, photoId }, true)
        .then(blob => {
          if (closed) return;
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        })
        .catch(() => { if (!closed) setFailed(true); });
    }, { rootMargin: '300px' });
    observer.observe(element);
    return () => {
      closed = true;
      observer.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attendanceId, kind, photoId]);

  return (
    <div ref={box} className={cn('flex items-center justify-center overflow-hidden bg-muted', className)}>
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt={`${photo.name}, ${photoLabel(photo)}`} className="h-full w-full object-cover" />
      ) : failed ? (
        <ImageOff className="h-6 w-6 text-muted-foreground" aria-label="Photo could not be loaded" />
      ) : (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" aria-label="Loading photo" />
      )}
    </div>
  );
}

type Loaded = { photo: AttendancePhoto; file: File; url: string };

/** Opens photos side by side; one can be enlarged, and all of them shared or downloaded. */
export function PhotoViewer({ photos, title, onClose }: { photos: AttendancePhoto[] | null; title: string; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded[] | null>(null);
  const [failed, setFailed] = useState(0);
  const [zoomed, setZoomed] = useState<number | null>(null);

  useEffect(() => {
    if (!photos) return;
    let closed = false;
    const urls: string[] = [];
    setLoaded(null);
    setFailed(0);
    setZoomed(photos.length === 1 ? 0 : null);
    Promise.allSettled(photos.map(async photo => {
      const blob = await attendanceAPI.getPhotoFile(photo);
      return { photo, file: new File([blob], fileName(photo), { type: blob.type || 'image/jpeg' }) };
    })).then(results => {
      if (closed) return;
      const ready = results.flatMap(result => {
        if (result.status === 'rejected') return [];
        const url = URL.createObjectURL(result.value.file);
        urls.push(url);
        return [{ ...result.value, url }];
      });
      setLoaded(ready);
      setFailed(results.length - ready.length);
    });
    return () => {
      closed = true;
      urls.forEach(url => URL.revokeObjectURL(url));
    };
  }, [photos]);

  const move = useCallback((step: number) => {
    setZoomed(current => (current === null || !loaded?.length ? current : (current + step + loaded.length) % loaded.length));
  }, [loaded]);

  const active = zoomed === null ? null : loaded?.[zoomed] ?? null;
  const chosen = active ? [active] : loaded ?? [];
  const files = chosen.map(item => item.file);
  const canShare = files.length > 0 && typeof navigator.canShare === 'function' && navigator.canShare({ files });

  const share = async () => {
    try {
      await navigator.share({ files });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      toast({ title: 'Could not share', description: 'Download the photos and send them instead.', variant: 'destructive' });
    }
  };

  const download = () => {
    chosen.forEach(({ url, file }) => {
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
    });
  };

  return (
    <Dialog open={!!photos} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent
        className="max-h-[92vh] max-w-6xl grid-rows-[auto_minmax(0,1fr)_auto]"
        onKeyDown={event => {
          if (event.key === 'ArrowLeft') move(-1);
          if (event.key === 'ArrowRight') move(1);
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="min-h-40 overflow-y-auto">
          {!loaded ? (
            <div className="flex h-60 items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading photos" /></div>
          ) : loaded.length === 0 ? (
            <p className="py-16 text-center text-muted-foreground">These photos could not be loaded. They may have passed the 7-day limit.</p>
          ) : active ? (
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={active.url} alt={`${active.photo.name}, ${photoLabel(active.photo)}`} className="mx-auto max-h-[68vh] rounded-md object-contain" />
              {loaded.length > 1 && (
                <>
                  <Button size="icon" variant="secondary" className="absolute left-2 top-1/2" onClick={() => move(-1)} aria-label="Previous photo"><ChevronLeft className="h-5 w-5" /></Button>
                  <Button size="icon" variant="secondary" className="absolute right-2 top-1/2" onClick={() => move(1)} aria-label="Next photo"><ChevronRight className="h-5 w-5" /></Button>
                </>
              )}
            </div>
          ) : (
            <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', loaded.length > 2 && 'lg:grid-cols-3', loaded.length > 6 && 'xl:grid-cols-4')}>
              {loaded.map(({ photo, url }, index) => (
                <button key={photo.key} type="button" onClick={() => setZoomed(index)} className="rounded-md border text-left focus:outline-none focus:ring-2 focus:ring-ring">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt="" className="h-72 w-full rounded-t-md bg-muted object-contain" />
                  <span className="block truncate px-3 pt-2 text-sm font-medium">{photo.name}</span>
                  <span className="block px-3 pb-2 text-xs text-muted-foreground">{photoLabel(photo)}, {format(new Date(photo.at), 'dd MMM, hh:mm a')}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {failed > 0 && loaded && loaded.length > 0 && (
            <p className="mr-auto text-sm text-destructive">{failed} photo{failed === 1 ? '' : 's'} could not be loaded</p>
          )}
          {active && loaded && loaded.length > 1 && (
            <Button variant="outline" onClick={() => setZoomed(null)}><Grid2x2 className="mr-2 h-4 w-4" />Show all</Button>
          )}
          <Button variant="outline" disabled={files.length === 0} onClick={download}><Download className="mr-2 h-4 w-4" />Download{files.length > 1 ? ` (${files.length})` : ''}</Button>
          {canShare && <Button onClick={share}><Share2 className="mr-2 h-4 w-4" />Share{files.length > 1 ? ` (${files.length})` : ''}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
