"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { AlertOctagon, ArrowLeft, BadgeCheck, ClipboardPen, Loader2, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { Field, NoteDialog } from "@/components/quality/common";
import { PhotoGallery } from "@/components/quality/PhotoGallery";
import { RaiseNcrDialog } from "@/components/quality/RaiseNcrDialog";
import { InspectionResultBadge, InspectionStatusBadge, InspectionTypeBadge, NcrStatusBadge } from "@/components/quality/QualityBadges";
import {
  INSPECTION_RESULT_LABELS, errorMessage, formatDateTime, qualityAPI,
  type Inspection, type InspectionResult
} from "@/lib/api/qualityAPI";

const MAX_PHOTOS = 10;

export default function InspectionDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { hasPermission } = usePermissions();
  const canInspect = hasPermission("quality.inspect");
  const canApprove = hasPermission("quality.approve");

  const [rfi, setRfi] = useState<Inspection | null>(null);
  const [missing, setMissing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [result, setResult] = useState<InspectionResult>("approved");
  const [comments, setComments] = useState("");
  const [saving, setSaving] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [raising, setRaising] = useState(false);

  const load = useCallback(async () => {
    try {
      setRfi(await qualityAPI.inspection(id));
    } catch (error: any) {
      if (error?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the inspection"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const record = async () => {
    setSaving(true);
    try {
      setRfi(await qualityAPI.recordInspection(id, result, comments.trim()));
      setRecording(false);
      toast.success("Result recorded");
    } catch (error) {
      toast.error(errorMessage(error, "Could not record the result"));
    } finally {
      setSaving(false);
    }
  };

  const signOff = async () => {
    try {
      setRfi(await qualityAPI.signOffInspection(id));
      toast.success("Inspection signed off");
    } catch (error) {
      toast.error(errorMessage(error, "Could not sign off the inspection"));
    }
  };

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This inspection does not exist or is outside your projects.{" "}
          <Link href="/dashboard/quality/inspections" className="text-[#970E2C] underline">Back to inspections</Link>
        </CardContent>
      </Card>
    );
  }
  if (!rfi) return <Skeleton className="h-96 w-full" />;

  const me = user?._id;
  const mayRecord = canInspect && rfi.status === "requested" && (!rfi.inspector || rfi.inspector._id === me || canApprove);
  const maySignOff = canApprove && rfi.status === "inspected";
  const mayCancel = canInspect && rfi.status === "requested";
  const mayRaiseNcr = canInspect && rfi.result === "rejected" && !rfi.ncr;
  const mayAddPhotos = canInspect && (rfi.status === "requested" || rfi.status === "inspected");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/quality/inspections" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Inspections
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{rfi.rfiNumber} · {rfi.checkpoint.name}</h2>
            <InspectionStatusBadge status={rfi.status} />
            <InspectionResultBadge result={rfi.result} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {mayRecord && (
            <Button size="sm" className="gap-1.5" onClick={() => { setResult("approved"); setComments(""); setRecording(true); }}>
              <ClipboardPen className="h-4 w-4" /> Record result
            </Button>
          )}
          {maySignOff && (
            <Button size="sm" className="gap-1.5" onClick={signOff}>
              <BadgeCheck className="h-4 w-4" /> Sign off
            </Button>
          )}
          {mayRaiseNcr && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setRaising(true)}>
              <AlertOctagon className="h-4 w-4" /> Raise NCR
            </Button>
          )}
          {mayCancel && (
            <Button variant="outline" size="sm" className="gap-1.5 text-destructive" onClick={() => setCancelling(true)}>
              <XCircle className="h-4 w-4" /> Cancel request
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Request</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Project">{rfi.project?.name}</Field>
            <Field label="ITP">
              {rfi.itp && <Link href={`/dashboard/quality/itps/${rfi.itp._id}`} className="text-[#970E2C] hover:underline">{rfi.itp.itpNumber} · {rfi.itp.title}</Link>}
            </Field>
            <Field label="Inspection type"><InspectionTypeBadge type={rfi.checkpoint.inspectionType} /></Field>
            <Field label="Location">{rfi.location}</Field>
            <Field label="Chainage">{rfi.chainage}</Field>
            <Field label="Requested for">{formatDateTime(rfi.requestedFor)}</Field>
            <Field label="Requested by">{`${rfi.requestedBy?.name ?? ""} · ${formatDateTime(rfi.createdAt)}`}</Field>
            <Field label="Inspector">{rfi.inspector?.name ?? "Any quality inspector"}</Field>
            <Field label="Acceptance criteria" wide><span className="whitespace-pre-wrap">{rfi.checkpoint.acceptanceCriteria}</span></Field>
            {rfi.notes && <Field label="Notes" wide><span className="whitespace-pre-wrap">{rfi.notes}</span></Field>}
          </dl>
        </CardContent>
      </Card>

      {(rfi.result || rfi.status === "cancelled") && (
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Outcome</CardTitle></CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {rfi.result && (
                <>
                  <Field label="Result"><InspectionResultBadge result={rfi.result} /></Field>
                  <Field label="Inspected by">{rfi.inspectedBy && `${rfi.inspectedBy.name} · ${formatDateTime(rfi.inspectedAt)}`}</Field>
                  <Field label="Signed off by">{rfi.signedOffBy && `${rfi.signedOffBy.name} · ${formatDateTime(rfi.signedOffAt)}`}</Field>
                  {rfi.comments && <Field label="Comments" wide><span className="whitespace-pre-wrap">{rfi.comments}</span></Field>}
                  {rfi.ncr && (
                    <Field label="NCR">
                      <Link href={`/dashboard/quality/ncrs/${rfi.ncr._id}`} className="inline-flex items-center gap-2 text-[#970E2C] hover:underline">
                        {rfi.ncr.ncrNumber} <NcrStatusBadge status={rfi.ncr.status} />
                      </Link>
                    </Field>
                  )}
                </>
              )}
              {rfi.status === "cancelled" && (
                <>
                  <Field label="Cancelled by">{rfi.cancelledBy && `${rfi.cancelledBy.name} · ${formatDateTime(rfi.cancelledAt)}`}</Field>
                  <Field label="Reason" wide>{rfi.cancelReason}</Field>
                </>
              )}
            </dl>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Photos</CardTitle></CardHeader>
        <CardContent>
          <PhotoGallery
            photos={rfi.photos}
            max={MAX_PHOTOS}
            urlFor={photoId => qualityAPI.inspectionPhotoUrl(rfi._id, photoId)}
            onUpload={mayAddPhotos ? async file => setRfi(await qualityAPI.uploadInspectionPhoto(rfi._id, file)) : undefined}
          />
        </CardContent>
      </Card>

      <Dialog open={recording} onOpenChange={open => { if (!open) setRecording(false); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record inspection result</DialogTitle>
            <DialogDescription>Comments are required unless the work is approved as is.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Result</Label>
              <Select value={result} onValueChange={v => setResult(v as InspectionResult)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(INSPECTION_RESULT_LABELS) as InspectionResult[]).map(r => <SelectItem key={r} value={r}>{INSPECTION_RESULT_LABELS[r]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rfi-comments">Comments{result !== "approved" ? " *" : ""}</Label>
              <Textarea id="rfi-comments" rows={4} maxLength={2000} value={comments} onChange={e => setComments(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecording(false)}>Back</Button>
            <Button onClick={record} disabled={saving || (result !== "approved" && !comments.trim())} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NoteDialog
        open={cancelling}
        title="Cancel inspection request"
        label="Reason"
        confirmLabel="Cancel request"
        required
        destructive
        maxLength={500}
        onClose={() => setCancelling(false)}
        onConfirm={async reason => {
          try {
            setRfi(await qualityAPI.cancelInspection(id, reason));
            toast.success("Request cancelled");
          } catch (error) {
            toast.error(errorMessage(error, "Could not cancel the request"));
            throw error;
          }
        }}
      />

      <RaiseNcrDialog
        open={raising}
        description={`An NCR prefilled from ${rfi.rfiNumber}: the checkpoint, the inspector's comments and the photos.`}
        onClose={() => setRaising(false)}
        raise={severity => qualityAPI.raiseNcrFromInspection(id, severity)}
      />
    </div>
  );
}
