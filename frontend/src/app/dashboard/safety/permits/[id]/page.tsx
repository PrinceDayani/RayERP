"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Ban, CheckCheck, Lock, Pencil, Play, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Field, NoteDialog } from "@/components/quality/common";
import { PermitStatusBadge, permitExpired } from "@/components/safety/SafetyBadges";
import { PermitFormDialog } from "@/components/safety/PermitFormDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, formatDateTime } from "@/lib/api/qualityAPI";
import { OPEN_PERMIT_STATUSES, PERMIT_TYPE_LABELS, safetyAPI, type Permit } from "@/lib/api/safetyAPI";

type NoteAction = "approve" | "close" | "cancel";

const NOTE_DIALOGS: Record<NoteAction, { title: string; description: string; label: string; confirm: string; required?: boolean; destructive?: boolean }> = {
  approve: {
    title: "Approve permit",
    description: "The requester and receiver are told. Work starts once every precaution is checked.",
    label: "Approval note",
    confirm: "Approve",
  },
  close: {
    title: "Close permit",
    description: "Confirm the work is finished and the area is made safe.",
    label: "Closure note",
    confirm: "Close permit",
  },
  cancel: {
    title: "Cancel permit",
    description: "The permit's parties are told it is cancelled.",
    label: "Reason",
    confirm: "Cancel permit",
    required: true,
    destructive: true,
  },
};

export default function PermitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = usePermissions();
  const { user } = useAuth();
  const canManage = hasPermission("safety.manage");
  const canReport = hasPermission("safety.report");

  const [permit, setPermit] = useState<Permit | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [noteFor, setNoteFor] = useState<NoteAction | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPermit(await safetyAPI.permit(id));
    } catch (error) {
      if ((error as { response?: { status?: number } })?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the permit"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const run = async (action: () => Promise<Permit>, success: string, failure: string) => {
    setBusy(true);
    try {
      setPermit(await action());
      toast.success(success);
    } catch (error) {
      toast.error(errorMessage(error, failure));
      throw error;
    } finally {
      setBusy(false);
    }
  };

  const tick = (items: Array<{ _id: string; checked: boolean }>) =>
    run(() => safetyAPI.checkPrecautions(id, items), "Precautions updated", "Could not update the precautions").catch(() => undefined);

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This permit does not exist or you cannot see it. <Link href="/dashboard/safety/permits" className="text-[#970E2C] underline">Back to permits</Link>
        </CardContent>
      </Card>
    );
  }
  if (!permit) return <Skeleton className="h-96 w-full" />;

  const me = user?._id;
  const isRequester = !!me && permit.requestedBy?._id === me;
  const isParty = !!me && [permit.requestedBy?._id, permit.receiver?._id, permit.issuedBy?._id].includes(me);
  const canAct = canReport && (isParty || canManage);
  const precautions = permit.precautions || [];
  const allChecked = precautions.length > 0 && precautions.every(p => p.checked);
  const checkable = canAct && (permit.status === "requested" || permit.status === "approved");
  const open = OPEN_PERMIT_STATUSES.includes(permit.status);
  const expired = permitExpired(permit);
  const dialog = noteFor ? NOTE_DIALOGS[noteFor] : null;

  const confirmNote = (note: string) => {
    if (noteFor === "approve") return run(() => safetyAPI.approvePermit(id, note), "Permit approved", "Could not approve the permit");
    if (noteFor === "close") return run(() => safetyAPI.closePermit(id, note), "Permit closed", "Could not close the permit");
    return run(() => safetyAPI.cancelPermit(id, note), "Permit cancelled", "Could not cancel the permit");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/safety/permits" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Permits to work
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{permit.ptwNumber} · {PERMIT_TYPE_LABELS[permit.type]}</h2>
            <PermitStatusBadge status={permit.status} validTo={permit.validTo} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {permit.status === "requested" && canReport && (isRequester || canManage) && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          )}
          {permit.status === "requested" && canManage && (
            <Button size="sm" className="gap-1.5" disabled={busy || expired} onClick={() => setNoteFor("approve")}>
              <ShieldCheck className="h-4 w-4" /> Approve
            </Button>
          )}
          {permit.status === "approved" && canAct && (
            <Button
              size="sm"
              className="gap-1.5"
              disabled={busy || !allChecked || expired}
              title={allChecked ? undefined : "Check every precaution first"}
              onClick={() => run(() => safetyAPI.activatePermit(id), "Work started under the permit", "Could not start the permit").catch(() => undefined)}
            >
              <Play className="h-4 w-4" /> Start work
            </Button>
          )}
          {(permit.status === "active" || permit.status === "approved") && canAct && (
            <Button variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={() => setNoteFor("close")}>
              <Lock className="h-4 w-4" /> Close
            </Button>
          )}
          {open && canReport && ((isRequester && permit.status === "requested") || canManage) && (
            <Button variant="outline" size="sm" className="gap-1.5 text-destructive" disabled={busy} onClick={() => setNoteFor("cancel")}>
              <Ban className="h-4 w-4" /> Cancel
            </Button>
          )}
        </div>
      </div>

      {expired && (
        <p className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          This permit is still {permit.status} although its validity ended {formatDateTime(permit.validTo)}. Close or cancel it; request a new permit to continue the work.
        </p>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Project">{permit.project?.name}</Field>
            <Field label="Location">{permit.location}</Field>
            <Field label="Workers">{permit.workerCount}</Field>
            <Field label="Valid from">{formatDateTime(permit.validFrom)}</Field>
            <Field label="Valid to">{formatDateTime(permit.validTo)}</Field>
            <Field label="Requested by">{permit.requestedBy?.name}{permit.createdAt ? ` · ${formatDateTime(permit.createdAt)}` : ""}</Field>
            <Field label="Receiver">{permit.receiver?.name}</Field>
            <Field label="Issued by">{permit.issuedBy && `${permit.issuedBy.name}${permit.approvedAt ? ` · ${formatDateTime(permit.approvedAt)}` : ""}`}</Field>
            <Field label="Started">{permit.activatedAt && formatDateTime(permit.activatedAt)}</Field>
            <Field label="Work to be done" wide><span className="whitespace-pre-wrap">{permit.workDescription}</span></Field>
            {permit.approvalNote && <Field label="Approval note" wide><span className="whitespace-pre-wrap">{permit.approvalNote}</span></Field>}
            {permit.closedAt && (
              <Field label="Closed" wide>
                {formatDateTime(permit.closedAt)}{permit.closedBy ? ` · ${permit.closedBy.name}` : ""}{permit.closureNote ? ` · ${permit.closureNote}` : ""}
              </Field>
            )}
            {permit.cancelledAt && (
              <Field label="Cancelled" wide>
                {formatDateTime(permit.cancelledAt)}{permit.cancelledBy ? ` · ${permit.cancelledBy.name}` : ""}{permit.cancelReason ? ` · ${permit.cancelReason}` : ""}
              </Field>
            )}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Precautions</CardTitle>
              <CardDescription>
                {precautions.filter(p => p.checked).length} of {precautions.length} in place.
                {checkable ? " Tick each one as it is put in place." : ""}
              </CardDescription>
            </div>
            {checkable && !allChecked && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                disabled={busy}
                onClick={() => tick(precautions.filter(p => !p.checked).map(p => ({ _id: p._id, checked: true })))}
              >
                <CheckCheck className="h-4 w-4" /> Tick all
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {precautions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No precautions listed.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {precautions.map(p => (
                <li key={p._id} className="flex items-start gap-3 p-3 text-sm">
                  <Checkbox
                    className="mt-0.5"
                    checked={p.checked}
                    disabled={!checkable || busy}
                    aria-label={p.item}
                    onCheckedChange={v => tick([{ _id: p._id, checked: v === true }])}
                  />
                  <div className="min-w-0">
                    <p className={p.checked ? "" : "text-muted-foreground"}>{p.item}</p>
                    {p.checked && p.checkedAt && (
                      <p className="text-xs text-muted-foreground">{p.checkedBy?.name ?? "Checked"} · {formatDateTime(p.checkedAt)}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <PermitFormDialog
        open={editing}
        permit={permit}
        onClose={() => setEditing(false)}
        onSaved={saved => { setPermit(saved); setEditing(false); }}
      />
      <NoteDialog
        open={noteFor !== null}
        title={dialog?.title ?? ""}
        description={dialog?.description}
        label={dialog?.label ?? ""}
        confirmLabel={dialog?.confirm ?? ""}
        required={dialog?.required}
        destructive={dialog?.destructive}
        maxLength={noteFor === "cancel" ? 500 : 1000}
        onClose={() => setNoteFor(null)}
        onConfirm={confirmNote}
      />
    </div>
  );
}
