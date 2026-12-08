"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { contractsAPI, contractsError, type Measurement } from "@/lib/api/contractsAPI";

const MAX_PHOTOS = 6;

/** Photo thumbnails of a measurement, read through the authenticated API; upload and remove while editable. */
export function MeasurementPhotos({ entry, editable, onChanged }: { entry: Measurement; editable: boolean; onChanged: () => void }) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const photoKey = entry.photos.map(p => p.photoId).join(",");

  useEffect(() => {
    let live = true;
    const created: string[] = [];
    Promise.all(entry.photos.map(photo =>
      contractsAPI.photoBlob(entry._id, photo.photoId)
        .then(blob => [photo.photoId, URL.createObjectURL(blob)] as const)
        .catch(() => null)
    )).then(results => {
      const map: Record<string, string> = {};
      results.forEach(result => {
        if (!result) return;
        created.push(result[1]);
        map[result[0]] = result[1];
      });
      if (live) setUrls(map);
      else created.forEach(url => URL.revokeObjectURL(url));
    });
    return () => {
      live = false;
      created.forEach(url => URL.revokeObjectURL(url));
    };
    // photoKey carries the photo list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry._id, photoKey]);

  const upload = async (file: File) => {
    setBusy(true);
    try {
      await contractsAPI.uploadPhoto(entry._id, file);
      toast.success("Photo added");
      onChanged();
    } catch (error) {
      toast.error(contractsError(error, "Could not upload the photo"));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  const remove = async (photoId: string) => {
    setBusy(true);
    try {
      await contractsAPI.deletePhoto(entry._id, photoId);
      toast.success("Photo removed");
      onChanged();
    } catch (error) {
      toast.error(contractsError(error, "Could not remove the photo"));
    } finally {
      setBusy(false);
    }
  };

  if (!entry.photos.length && !editable) return <p className="text-sm text-muted-foreground">No photos.</p>;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {entry.photos.map(photo => (
          <div key={photo.photoId} className="relative h-24 w-24 overflow-hidden rounded-md border bg-muted">
            {urls[photo.photoId] ? (
              <a href={urls[photo.photoId]} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={urls[photo.photoId]} alt="Measurement photo" className="h-full w-full object-cover" />
              </a>
            ) : (
              <div className="flex h-full items-center justify-center"><Loader2 className="h-4 w-4 animate-spin text-muted-foreground" /></div>
            )}
            {editable && (
              <button
                type="button"
                onClick={() => remove(photo.photoId)}
                disabled={busy}
                aria-label="Remove photo"
                className="absolute right-1 top-1 rounded bg-background/80 p-0.5 text-rose-600 hover:bg-background"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>
      {editable && entry.photos.length < MAX_PHOTOS && (
        <>
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={e => e.target.files?.[0] && upload(e.target.files[0])}
          />
          <Button type="button" variant="outline" size="sm" className="gap-1" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />} Add photo
          </Button>
          <p className="text-xs text-muted-foreground">JPEG, PNG or WebP, up to 5 MB; at most {MAX_PHOTOS} per entry.</p>
        </>
      )}
    </div>
  );
}
