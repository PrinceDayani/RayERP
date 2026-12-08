"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, BadgeCheck, CheckCircle2, Lock, Pencil, RotateCcw, Undo2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { Field, NoteDialog, Pill } from "@/components/quality/common";
import { PhotoGallery } from "@/components/quality/PhotoGallery";
import { NcrStatusBadge, SeverityBadge } from "@/components/quality/QualityBadges";
import { NcrFormDialog } from "@/components/quality/NcrFormDialog";
import {
  NCR_ACTION_TYPE_LABELS, NCR_SOURCE_LABELS, dayInput, errorMessage, formatDateTime, formatDay, personName, qualityAPI, todayInput,
  type Ncr, type NcrAction
} from "@/lib/api/qualityAPI";

const MAX_PHOTOS = 20;

const sourceLink = (ncr: Ncr) =>
  ncr.sourceId && ncr.source === "inspection"
    ? `/dashboard/quality/inspections/${ncr.sourceId}`
    : ncr.sourceId && ncr.source === "test"
      ? `/dashboard/quality/tests/${ncr.sourceId}`
      : null;

export default function NcrDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const { hasPermission } = usePermissions();
  const canInspect = hasPermission("quality.inspect");
  const canApprove = hasPermission("quality.approve");

  const [ncr, setNcr] = useState<Ncr | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [completing, setCompleting] = useState<NcrAction | null>(null);
  const [closing, setClosing] = useState(false);

  const load = useCallback(async () => {
    try {
      setNcr(await qualityAPI.ncr(id));
    } catch (error: any) {
      if (error?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the NCR"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<Ncr>, success: string, failure: string) => {
    try {
      setNcr(await fn());
      toast.success(success);
    } catch (error) {
      toast.error(errorMessage(error, failure));
      throw error;
    }
  };

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This NCR does not exist or is outside your projects. <Link href="/dashboard/quality/ncrs" className="text-[#970E2C] underline">Back to NCRs</Link>
        </CardContent>
      </Card>
    );
  }
  if (!ncr) return <Skeleton className="h-96 w-full" />;

  const closed = ncr.status === "closed";
  const me = user?._id;
  const today = todayInput();
  const link = sourceLink(ncr);
  const ownerId = (a: NcrAction) => (typeof a.owner === "object" ? a.owner._id : a.owner);
  const mayUpdateAction = (a: NcrAction) => !closed && (canInspect || ownerId(a) === me);
  const allDone = ncr.actions.length > 0 && ncr.actions.every(a => a.status === "done");
  const hasCorrective = ncr.actions.some(a => a.type === "corrective");
  const ignore = () => undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/quality/ncrs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> NCRs
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{ncr.ncrNumber} · {ncr.title}</h2>
            <NcrStatusBadge status={ncr.status} />
            <SeverityBadge severity={ncr.severity} />
          </div>
        </div>
        {!closed && (
          <div className="flex flex-wrap gap-2">
            {canInspect && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" /> Edit
              </Button>
            )}
            {canInspect && ncr.status === "open" && (
              <Button
                size="sm"
                className="gap-1.5"
                disabled={!allDone || !hasCorrective}
                title={!hasCorrective ? "Add a corrective action first" : !allDone ? "Every action must be done first" : undefined}
                onClick={() => run(() => qualityAPI.setNcrStatus(id, "action_taken"), "Marked as action taken", "Could not update the NCR").catch(ignore)}
              >
                <CheckCircle2 className="h-4 w-4" /> Action taken
              </Button>
            )}
            {canInspect && ncr.status === "action_taken" && (
              <Button size="sm" className="gap-1.5" onClick={() => run(() => qualityAPI.setNcrStatus(id, "verified"), "Corrective action verified", "Could not verify").catch(ignore)}>
                <BadgeCheck className="h-4 w-4" /> Verify
              </Button>
            )}
            {canApprove && ncr.status === "verified" && (
              <Button size="sm" className="gap-1.5" onClick={() => setClosing(true)}>
                <Lock className="h-4 w-4" /> Close NCR
              </Button>
            )}
            {canInspect && ncr.status !== "open" && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => run(() => qualityAPI.setNcrStatus(id, "open"), "NCR reopened", "Could not reopen").catch(ignore)}>
                <RotateCcw className="h-4 w-4" /> Reopen
              </Button>
            )}
          </div>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Details</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Project">{ncr.project?.name}</Field>
            <Field label="Source">
              {link ? <Link href={link} className="text-[#970E2C] hover:underline">{NCR_SOURCE_LABELS[ncr.source]}</Link> : NCR_SOURCE_LABELS[ncr.source]}
            </Field>
            <Field label="Location">{ncr.location}</Field>
            <Field label="Raised by">{`${ncr.raisedBy?.name ?? ""} · ${formatDateTime(ncr.createdAt)}`}</Field>
            <Field label="Action taken">{ncr.actionTakenAt && formatDateTime(ncr.actionTakenAt)}</Field>
            <Field label="Verified by">{ncr.verifiedBy && `${ncr.verifiedBy.name} · ${formatDateTime(ncr.verifiedAt)}`}</Field>
            {closed && <Field label="Closed by">{ncr.closedBy && `${ncr.closedBy.name} · ${formatDateTime(ncr.closedAt)}`}</Field>}
            {ncr.closureNote && <Field label="Closure note" wide><span className="whitespace-pre-wrap">{ncr.closureNote}</span></Field>}
            <Field label="Description" wide><span className="whitespace-pre-wrap">{ncr.description}</span></Field>
            <Field label="Root cause" wide>{ncr.rootCause && <span className="whitespace-pre-wrap">{ncr.rootCause}</span>}</Field>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Actions</CardTitle>
          <CardDescription>The owner or a quality inspector marks each action done. Closing needs every action done and verified.</CardDescription>
        </CardHeader>
        <CardContent>
          {ncr.actions.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No actions yet.{canInspect && !closed ? " Use Edit to add them." : ""}</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Type</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Due</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ncr.actions.map(a => {
                    const late = a.status !== "done" && dayInput(a.dueDate) < today;
                    return (
                      <TableRow key={a._id}>
                        <TableCell>{NCR_ACTION_TYPE_LABELS[a.type]}</TableCell>
                        <TableCell className="max-w-[320px]">
                          <div className="whitespace-pre-wrap">{a.description}</div>
                          {a.note && <div className="mt-1 text-xs text-muted-foreground">Note: {a.note}</div>}
                        </TableCell>
                        <TableCell>{personName(a.owner)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-1.5">{formatDay(a.dueDate)}{late && <Pill tone="red">Overdue</Pill>}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {a.status === "done" ? (
                            <div>
                              <Pill tone="green">Done</Pill>
                              <div className="mt-1 text-xs text-muted-foreground">{a.completedBy?.name} · {formatDay(a.completedAt)}</div>
                            </div>
                          ) : <Pill tone="amber">Open</Pill>}
                        </TableCell>
                        <TableCell className="text-right">
                          {mayUpdateAction(a) && a._id && (a.status === "done" ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => run(() => qualityAPI.updateNcrAction(id, a._id!, "open"), "Action reopened", "Could not update the action").catch(ignore)}
                            >
                              <Undo2 className="h-3.5 w-3.5" /> Reopen
                            </Button>
                          ) : (
                            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCompleting(a)}>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Mark done
                            </Button>
                          ))}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Photos</CardTitle></CardHeader>
        <CardContent>
          <PhotoGallery
            photos={ncr.photos}
            max={MAX_PHOTOS}
            urlFor={photoId => qualityAPI.ncrPhotoUrl(ncr._id, photoId)}
            onUpload={canInspect && !closed ? async file => setNcr(await qualityAPI.uploadNcrPhoto(ncr._id, file)) : undefined}
          />
        </CardContent>
      </Card>

      <NcrFormDialog open={editing} ncr={ncr} onClose={() => setEditing(false)} onSaved={saved => { setEditing(false); setNcr(saved); }} />

      <NoteDialog
        open={!!completing}
        title="Mark action done"
        description={completing?.description}
        label="What was done"
        confirmLabel="Mark done"
        onClose={() => setCompleting(null)}
        onConfirm={note => run(() => qualityAPI.updateNcrAction(id, completing!._id!, "done", note || undefined), "Action marked done", "Could not update the action")}
      />

      <NoteDialog
        open={closing}
        title={`Close ${ncr.ncrNumber}`}
        description="An NCR is closed by someone other than the person who raised it."
        label="Closure note"
        confirmLabel="Close NCR"
        onClose={() => setClosing(false)}
        onConfirm={note => run(() => qualityAPI.closeNcr(id, note), "NCR closed", "Could not close the NCR")}
      />
    </div>
  );
}
