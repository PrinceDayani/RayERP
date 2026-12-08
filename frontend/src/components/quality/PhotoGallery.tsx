"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { ImageOff, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  IMAGE_ACCEPT, MAX_UPLOAD_BYTES, errorMessage, fetchObjectUrl, formatDateTime, personName, type StoredFile
} from "@/lib/api/qualityAPI";

/** An image from an authenticated endpoint, loaded as a blob. */
export function ProtectedImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    setUrl(null);
    setFailed(false);
    fetchObjectUrl(src)
      .then(u => {
        if (cancelled) URL.revokeObjectURL(u);
        else { objectUrl = u; setUrl(u); }
      })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src]);

  if (failed) {
    return (
      <div className={`flex items-center justify-center bg-muted text-muted-foreground ${className ?? ""}`}>
        <ImageOff className="h-5 w-5" aria-label="Photo unavailable" />
      </div>
    );
  }
  if (!url) {
    return (
      <div className={`flex items-center justify-center bg-muted ${className ?? ""}`}>
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}

interface PhotoGalleryProps {
  photos: StoredFile[];
  /** API path of a photo, e.g. qualityAPI.ncrPhotoUrl(id, photoId). */
  urlFor: (photoId: string) => string;
  /** Uploads a picked photo; absent when the user may not add photos. */
  onUpload?: (file: File) => Promise<unknown>;
  max?: number;
  emptyText?: string;
  /** Optional caption per photo, e.g. the audit item it shows. */
  labelFor?: (photo: StoredFile) => string | undefined;
}

/** Photo thumbnails with a full-size viewer, and an upload button for JPEG, PNG or WebP up to 10 MB. */
export function PhotoGallery({ photos, urlFor, onUpload, max, emptyText = "No photos yet.", labelFor }: PhotoGalleryProps) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [viewing, setViewing] = useState<StoredFile | null>(null);
  const full = max !== undefined && photos.length >= max;
  const captionOf = (photo: StoredFile) => photo.caption || labelFor?.(photo);

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!file || !onUpload) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Photos must be 10 MB or smaller");
      return;
    }
    setUploading(true);
    try {
      await onUpload(file);
      toast.success("Photo added");
    } catch (error) {
      toast.error(errorMessage(error, "Could not upload the photo"));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      {photos.length === 0 ? (
        <p className="text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {photos.map((photo, i) => (
            <button
              key={photo._id}
              type="button"
              onClick={() => setViewing(photo)}
              className="group overflow-hidden rounded-md border text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ProtectedImage
                src={urlFor(photo._id)}
                alt={captionOf(photo) || `Photo ${i + 1}`}
                className="aspect-square w-full object-cover transition-transform group-hover:scale-105"
              />
              {captionOf(photo) && <p className="truncate px-1.5 py-1 text-xs text-muted-foreground">{captionOf(photo)}</p>}
            </button>
          ))}
        </div>
      )}
      {onUpload && !full && (
        <>
          <input ref={input} type="file" accept={IMAGE_ACCEPT} className="hidden" onChange={e => pick(e.target.files?.[0])} />
          <Button variant="outline" size="sm" className="gap-1.5" disabled={uploading} onClick={() => input.current?.click()}>
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            Add photo
          </Button>
        </>
      )}
      {onUpload && full && <p className="text-xs text-muted-foreground">The limit of {max} photos is reached.</p>}

      <Dialog open={!!viewing} onOpenChange={open => { if (!open) setViewing(null); }}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>{(viewing && captionOf(viewing)) || "Photo"}</DialogTitle>
            <DialogDescription>
              {viewing ? `${personName(viewing.uploadedBy) || "Uploaded"} · ${formatDateTime(viewing.uploadedAt)}` : ""}
            </DialogDescription>
          </DialogHeader>
          {viewing && (
            <ProtectedImage src={urlFor(viewing._id)} alt={captionOf(viewing) || "Photo"} className="max-h-[70vh] w-full rounded-md object-contain" />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
