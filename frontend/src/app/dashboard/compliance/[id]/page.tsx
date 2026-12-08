"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ArrowLeft, CalendarPlus, Download, FileText, Loader2, Pencil, RefreshCcw, Trash2, Upload
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { usePermissions } from "@/hooks/usePermissions";
import {
  ISSUER_LABELS, KIND_LABELS, STATUS_LABELS, TYPE_LABELS,
  complianceAPI, errorMessage, formatDay, formatINR,
  type Attachment, type Instrument, type StatusChange
} from "@/lib/api/complianceAPI";
import { ExpiryBadge, StatusBadge } from "@/components/compliance/ComplianceBadges";
import { InstrumentFormDialog } from "@/components/compliance/InstrumentFormDialog";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
const STATUS_CHOICES: StatusChange[] = ["released", "invoked", "active", "expired"];
const STATUS_CHOICE_LABELS: Record<StatusChange, string> = {
  released: "Released (returned by the beneficiary)",
  invoked: "Invoked (encashed by the beneficiary)",
  active: "Active",
  expired: "Expired",
};

const today = () => new Date().toLocaleDateString("en-CA");
const fileSize = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** A file the user picked, or a message when it is too large. */
const pickFile = (input: HTMLInputElement | null): File | null => {
  const file = input?.files?.[0] ?? null;
  if (file && file.size > MAX_FILE_BYTES) {
    toast.error("Files must be 10 MB or smaller");
    if (input) input.value = "";
    return null;
  }
  return file;
};

function Field({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2 lg:col-span-3" : ""}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{children || <span className="text-muted-foreground">—</span>}</dd>
    </div>
  );
}

export default function InstrumentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("compliance.manage");

  const [instrument, setInstrument] = useState<Instrument | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [extending, setExtending] = useState(false);
  const [extension, setExtension] = useState({ newValidTill: "", newClaimPeriodEnd: "", note: "" });
  const [changingStatus, setChangingStatus] = useState(false);
  const [statusForm, setStatusForm] = useState<{ status: StatusChange; date: string; note: string }>({ status: "released", date: today(), note: "" });
  const [deleting, setDeleting] = useState(false);
  const [removingAttachment, setRemovingAttachment] = useState<Attachment | null>(null);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const extensionFile = useRef<HTMLInputElement>(null);
  const attachmentFile = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setInstrument(await complianceAPI.get(id));
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 404 || status === 400) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the instrument"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const run = async (action: () => Promise<Instrument | void>, success: string, failure: string) => {
    setBusy(true);
    try {
      const updated = await action();
      if (updated) setInstrument(updated);
      toast.success(success);
      return true;
    } catch (error) {
      toast.error(errorMessage(error, failure));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveExtension = async () => {
    const file = pickFile(extensionFile.current);
    const ok = await run(
      () => complianceAPI.extend(id, { ...extension, file: file ?? undefined }),
      "Extension recorded",
      "Could not record the extension"
    );
    if (ok) setExtending(false);
  };

  const saveStatus = async () => {
    const ok = await run(
      () => complianceAPI.setStatus(id, statusForm.status, statusForm.date, statusForm.note),
      "Status updated",
      "Could not change the status"
    );
    if (ok) setChangingStatus(false);
  };

  const uploadAttachment = async () => {
    const file = pickFile(attachmentFile.current);
    if (!file) return toast.error("Choose a PDF or image first");
    const ok = await run(() => complianceAPI.attach(id, file, label), "Attachment added", "Could not upload the file");
    if (ok) {
      setLabel("");
      if (attachmentFile.current) attachmentFile.current.value = "";
    }
  };

  const download = async (attachment: Attachment) => {
    try {
      await complianceAPI.download(id, attachment);
    } catch (error) {
      toast.error(errorMessage(error, "Could not download the file"));
    }
  };

  const confirmDelete = async () => {
    const ok = await run(() => complianceAPI.remove(id).then(() => undefined), "Instrument deleted", "Could not delete the instrument");
    setDeleting(false);
    if (ok) router.push("/dashboard/compliance");
  };

  const confirmRemoveAttachment = async () => {
    if (!removingAttachment) return;
    await run(() => complianceAPI.removeAttachment(id, removingAttachment._id), "Attachment deleted", "Could not delete the attachment");
    setRemovingAttachment(null);
  };

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This instrument does not exist or was deleted. <Link href="/dashboard/compliance" className="text-[#970E2C] underline">Back to the register</Link>
        </CardContent>
      </Card>
    );
  }
  if (!instrument) return <Skeleton className="h-96 w-full" />;

  const closed = instrument.status === "released" || instrument.status === "invoked";
  const attachmentsById = new Map(instrument.attachments.map(a => [a._id, a]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/compliance" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Register
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{TYPE_LABELS[instrument.type]} {instrument.number}</h2>
            <StatusBadge status={instrument.effectiveStatus} />
            <ExpiryBadge daysLeft={instrument.daysLeft} status={instrument.effectiveStatus} />
          </div>
        </div>
        {canManage && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            {!closed && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setExtension({ newValidTill: "", newClaimPeriodEnd: "", note: "" }); setExtending(true); }}>
                <CalendarPlus className="h-4 w-4" /> Record extension
              </Button>
            )}
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setStatusForm({ status: closed ? "active" : "released", date: today(), note: "" }); setChangingStatus(true); }}>
              <RefreshCcw className="h-4 w-4" /> Change status
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 text-destructive" onClick={() => setDeleting(true)}>
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Category">{KIND_LABELS[instrument.kind]}</Field>
            <Field label={ISSUER_LABELS[instrument.kind]}>{instrument.issuer}</Field>
            <Field label="Beneficiary">{instrument.beneficiary}</Field>
            <Field label={instrument.kind === "insurance" ? "Sum insured" : "Amount"}>
              {instrument.amount !== undefined && instrument.amount !== null ? formatINR(instrument.amount) : null}
            </Field>
            <Field label="Issue date">{instrument.issueDate ? formatDay(instrument.issueDate) : null}</Field>
            <Field label="Valid till">{instrument.validTill ? formatDay(instrument.validTill) : null}</Field>
            {instrument.kind === "guarantee" && (
              <Field label="Claim period end">{instrument.claimPeriodEnd ? formatDay(instrument.claimPeriodEnd) : null}</Field>
            )}
            <Field label="Project">
              {instrument.project && (
                <Link href={`/dashboard/projects/${instrument.project._id}`} className="text-[#970E2C] hover:underline">
                  {instrument.project.name}{instrument.project.jobNumber ? ` (${instrument.project.jobNumber})` : ""}
                </Link>
              )}
            </Field>
            <Field label="Tender">
              {instrument.tender && (
                <Link href={`/dashboard/tenders/${instrument.tender._id}`} className="text-[#970E2C] hover:underline">
                  {instrument.tender.tenderNumber}: {instrument.tender.title}
                </Link>
              )}
            </Field>
            <Field label="Contact">
              {instrument.contact && `${instrument.contact.name}${instrument.contact.company ? ` (${instrument.contact.company})` : ""}`}
            </Field>
            {instrument.statusDate && (
              <Field label={`${STATUS_LABELS[instrument.status]} on`}>
                {formatDay(instrument.statusDate)}{instrument.statusNote ? ` · ${instrument.statusNote}` : ""}
              </Field>
            )}
            <Field label="Recorded by">
              {instrument.createdBy?.name}{instrument.createdAt ? ` · ${new Date(instrument.createdAt).toLocaleDateString("en-IN")}` : ""}
            </Field>
            {instrument.description && <Field label="Notes" wide><span className="whitespace-pre-wrap">{instrument.description}</span></Field>}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Extensions</CardTitle>
          <CardDescription>Each extension moves the validity date and keeps the bank&apos;s amendment or renewed policy.</CardDescription>
        </CardHeader>
        <CardContent>
          {instrument.extensions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Not extended.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {[...instrument.extensions].reverse().map(ext => {
                const doc = ext.document ? attachmentsById.get(ext.document) : undefined;
                return (
                  <li key={ext._id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <div>
                      <div className="font-medium">
                        {ext.previousValidTill ? `${formatDay(ext.previousValidTill)} → ` : "Valid till "}{formatDay(ext.newValidTill)}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {ext.newClaimPeriodEnd && `Claim period to ${formatDay(ext.newClaimPeriodEnd)} · `}
                        Recorded {new Date(ext.recordedAt).toLocaleDateString("en-IN")}{ext.recordedBy ? ` by ${ext.recordedBy.name}` : ""}
                      </div>
                      {ext.note && <div className="mt-1 whitespace-pre-wrap text-xs">{ext.note}</div>}
                    </div>
                    {doc && (
                      <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => download(doc)}>
                        <Download className="h-4 w-4" /> {doc.fileName}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Attachments</CardTitle>
          <CardDescription>PDF or image, up to 10 MB. Stored privately and downloaded only by signed-in users.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {instrument.attachments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No files attached.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {instrument.attachments.map(a => (
                <li key={a._id} className="flex items-center justify-between gap-2 p-3 text-sm">
                  <div className="flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{a.label || a.fileName}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {a.label ? `${a.fileName} · ` : ""}{fileSize(a.size)} · {new Date(a.uploadedAt).toLocaleDateString("en-IN")}
                        {a.uploadedBy ? ` · ${a.uploadedBy.name}` : ""}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0">
                    <Button variant="ghost" size="icon" aria-label={`Download ${a.fileName}`} onClick={() => download(a)}>
                      <Download className="h-4 w-4" />
                    </Button>
                    {canManage && (
                      <Button variant="ghost" size="icon" aria-label={`Delete ${a.fileName}`} onClick={() => setRemovingAttachment(a)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <div className="flex flex-wrap items-end gap-2 rounded-md border border-dashed p-3">
              <div className="min-w-[200px] flex-1 space-y-1.5">
                <Label htmlFor="ci-file">File</Label>
                <Input id="ci-file" ref={attachmentFile} type="file" accept={ACCEPT} />
              </div>
              <div className="min-w-[180px] flex-1 space-y-1.5">
                <Label htmlFor="ci-label">Label (optional)</Label>
                <Input id="ci-label" value={label} maxLength={120} placeholder="e.g. BG original scan" onChange={e => setLabel(e.target.value)} />
              </div>
              <Button onClick={uploadAttachment} disabled={busy} className="gap-1.5">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Upload
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <InstrumentFormDialog
        open={editing}
        instrument={instrument}
        onClose={() => setEditing(false)}
        onSaved={saved => { setInstrument(saved); setEditing(false); }}
      />

      <Dialog open={extending} onOpenChange={open => !open && setExtending(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Record extension</DialogTitle>
            <DialogDescription>
              Currently valid till {instrument.validTill ? formatDay(instrument.validTill) : "—"}. Alerts restart for the new date.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ext-valid">New valid till *</Label>
              <Input id="ext-valid" type="date" value={extension.newValidTill} onChange={e => setExtension(p => ({ ...p, newValidTill: e.target.value }))} />
            </div>
            {instrument.kind === "guarantee" && (
              <div className="space-y-1.5">
                <Label htmlFor="ext-claim">New claim period end</Label>
                <Input id="ext-claim" type="date" value={extension.newClaimPeriodEnd} onChange={e => setExtension(p => ({ ...p, newClaimPeriodEnd: e.target.value }))} />
              </div>
            )}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ext-file">Amendment letter / renewed policy</Label>
              <Input id="ext-file" ref={extensionFile} type="file" accept={ACCEPT} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ext-note">Note</Label>
              <Textarea id="ext-note" rows={2} maxLength={1000} value={extension.note} onChange={e => setExtension(p => ({ ...p, note: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExtending(false)}>Cancel</Button>
            <Button onClick={saveExtension} disabled={busy || !extension.newValidTill} className="gap-2">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={changingStatus} onOpenChange={open => !open && setChangingStatus(false)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Change status</DialogTitle>
            <DialogDescription>Released and invoked instruments stop raising expiry alerts.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Status</Label>
              <Select value={statusForm.status} onValueChange={v => setStatusForm(p => ({ ...p, status: v as StatusChange }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {STATUS_CHOICES.map(s => <SelectItem key={s} value={s}>{STATUS_CHOICE_LABELS[s]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="st-date">Date</Label>
              <Input id="st-date" type="date" value={statusForm.date} onChange={e => setStatusForm(p => ({ ...p, date: e.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="st-note">Note</Label>
              <Textarea id="st-note" rows={2} maxLength={1000} value={statusForm.note} onChange={e => setStatusForm(p => ({ ...p, note: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setChangingStatus(false)}>Cancel</Button>
            <Button onClick={saveStatus} disabled={busy} className="gap-2">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting} onOpenChange={open => !open && setDeleting(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {TYPE_LABELS[instrument.type]} {instrument.number}?</AlertDialogTitle>
            <AlertDialogDescription>
              The record, its extension history and its {instrument.attachments.length} attachment(s) are removed. To keep the history, change the status to released instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!removingAttachment} onOpenChange={open => !open && setRemovingAttachment(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{removingAttachment?.fileName}”?</AlertDialogTitle>
            <AlertDialogDescription>The file is removed from storage. Any extension that referred to it keeps its dates.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmRemoveAttachment}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
