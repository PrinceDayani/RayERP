"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, CheckCircle2, Loader2, Pencil, Plus, Save, Trash2, Undo2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Field } from "@/components/quality/common";
import { PhotoGallery } from "@/components/quality/PhotoGallery";
import { ActionStatusBadge, AuditStatusBadge, ResponseBadge, ScoreBadge } from "@/components/safety/SafetyBadges";
import { AuditActionDialog, AuditFormDialog } from "@/components/safety/AuditFormDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { errorMessage, formatDateTime, formatDay, personName, type PersonRef, type StoredFile } from "@/lib/api/qualityAPI";
import {
  AUDIT_RESPONSE_LABELS, AUDIT_TYPE_LABELS, safetyAPI,
  type AuditItem, type AuditItemInput, type AuditPhoto, type AuditResponse, type SafetyAudit
} from "@/lib/api/safetyAPI";

const MAX_PHOTOS = 30;
const UNANSWERED = "unanswered";
const GENERAL = "general";

const draftFrom = (items: AuditItem[] = []): AuditItemInput[] =>
  items.map(i => ({ _id: i._id, category: i.category ?? "", item: i.item, response: i.response ?? "", observation: i.observation ?? "" }));

/** Same rule as the server: compliant share of the answered, applicable items. */
const scoreOf = (items: AuditItemInput[]) => {
  const compliant = items.filter(i => i.response === "compliant").length;
  const scored = compliant + items.filter(i => i.response === "non_compliant").length;
  return scored ? Math.round((compliant / scored) * 1000) / 10 : null;
};

const ownerId = (owner: PersonRef | string) => (typeof owner === "object" ? owner._id : owner);

export default function AuditDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = usePermissions();
  const { user } = useAuth();
  const canManage = hasPermission("safety.manage");

  const [audit, setAudit] = useState<SafetyAudit | null>(null);
  const [missing, setMissing] = useState(false);
  const [draft, setDraft] = useState<AuditItemInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(false);
  const [actionItem, setActionItem] = useState<string | null>(null);
  const [photoItem, setPhotoItem] = useState(GENERAL);

  // Replies that do not change the checklist text (photos, details, actions) keep unsaved checklist edits.
  const accept = useCallback((next: SafetyAudit, resetDraft = true) => {
    setAudit(next);
    if (resetDraft) setDraft(draftFrom(next.items));
  }, []);

  const load = useCallback(async () => {
    try {
      accept(await safetyAPI.audit(id));
    } catch (error) {
      if ((error as { response?: { status?: number } })?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the audit"));
    }
  }, [id, accept]);

  useEffect(() => { load(); }, [load]);

  const saved = useMemo(() => new Map((audit?.items || []).map(i => [i._id!, i])), [audit]);
  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(draftFrom(audit?.items)), [draft, audit]);

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This audit does not exist or you cannot see it. <Link href="/dashboard/safety/audits" className="text-[#970E2C] underline">Back to audits</Link>
        </CardContent>
      </Card>
    );
  }
  if (!audit) return <Skeleton className="h-96 w-full" />;

  const draftAudit = audit.status === "draft";
  const editable = canManage && draftAudit;
  const items = audit.items || [];
  const photos = (audit.photos || []) as AuditPhoto[];
  const allAnswered = items.length > 0 && items.every(i => !!i.response);
  const liveScore = editable ? scoreOf(draft) : audit.score ?? null;

  const setRow = (index: number, patch: Partial<AuditItemInput>) =>
    setDraft(prev => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const saveChecklist = async () => {
    const blank = draft.findIndex(row => !row.item.trim());
    if (blank >= 0) {
      toast.error(`Item ${blank + 1} needs a description`);
      return;
    }
    setSaving(true);
    try {
      accept(await safetyAPI.updateAudit(id, {
        items: draft.map(row => ({
          ...(row._id ? { _id: row._id } : {}),
          category: row.category?.trim() || undefined,
          item: row.item.trim(),
          response: row.response || undefined,
          observation: row.observation?.trim() || undefined,
        })),
      }));
      toast.success("Checklist saved");
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the checklist"));
    } finally {
      setSaving(false);
    }
  };

  const complete = async () => {
    setSaving(true);
    try {
      accept(await safetyAPI.completeAudit(id));
      toast.success("Audit completed");
    } catch (error) {
      toast.error(errorMessage(error, "Could not complete the audit"));
    } finally {
      setSaving(false);
    }
  };

  const toggleAction = async (itemId: string, done: boolean) => {
    try {
      accept(await safetyAPI.updateAuditAction(id, itemId, done ? "open" : "done"), false);
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the corrective action"));
    }
  };

  const itemLabel = (photo: StoredFile) => {
    const itemId = (photo as AuditPhoto).item;
    return itemId ? saved.get(itemId)?.item : undefined;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/safety/audits" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Audits
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{audit.auditNumber} · {audit.title}</h2>
            <AuditStatusBadge status={audit.status} />
            <ScoreBadge score={liveScore} />
          </div>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Edit details
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={saving || dirty || !allAnswered}
              title={dirty ? "Save the checklist first" : allAnswered ? undefined : "Answer every checklist item first"}
              onClick={complete}
            >
              <CheckCircle2 className="h-4 w-4" /> Complete audit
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
            <Field label="Project">{audit.project?.name}</Field>
            <Field label="Type">{AUDIT_TYPE_LABELS[audit.type]}</Field>
            <Field label="Date">{formatDay(audit.auditDate)}</Field>
            <Field label="Area">{audit.area}</Field>
            <Field label="Auditor">{audit.auditor?.name}</Field>
            <Field label="Completed">{audit.completedAt && formatDateTime(audit.completedAt)}</Field>
            {audit.summary && <Field label="Summary" wide><span className="whitespace-pre-wrap">{audit.summary}</span></Field>}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Checklist</CardTitle>
              <CardDescription>
                {items.filter(i => i.response).length} of {items.length} answered
                {editable ? ". Non-compliant items can carry a corrective action once the checklist is saved." : "."}
              </CardDescription>
            </div>
            {editable && (
              <div className="flex gap-2">
                {dirty && (
                  <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setDraft(draftFrom(audit.items))}>
                    <Undo2 className="h-4 w-4" /> Discard changes
                  </Button>
                )}
                <Button size="sm" className="gap-1.5" disabled={saving || !dirty} onClick={saveChecklist}>
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save checklist
                </Button>
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {(editable ? draft.length : items.length) === 0 ? (
            <p className="text-sm text-muted-foreground">No checklist items yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[140px]">Category</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead className="w-[170px]">Response</TableHead>
                    <TableHead>Observation</TableHead>
                    <TableHead className="min-w-[220px]">Corrective action</TableHead>
                    {editable && <TableHead className="w-[48px]" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(editable ? draft : draftFrom(items)).map((row, i) => {
                    const stored = row._id ? saved.get(row._id) : undefined;
                    const action = stored?.action;
                    const hasPhotos = !!row._id && photos.some(p => p.item === row._id);
                    const mine = !!action && !!user?._id && ownerId(action.owner) === user._id;
                    return (
                      <TableRow key={row._id ?? `new-${i}`} className={cn(row.response === "non_compliant" && "bg-destructive/5")}>
                        <TableCell className="align-top">
                          {editable ? (
                            <Input aria-label={`Item ${i + 1} category`} maxLength={100} value={row.category ?? ""} onChange={e => setRow(i, { category: e.target.value })} />
                          ) : (
                            row.category || <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          {editable ? (
                            <Input aria-label={`Item ${i + 1}`} maxLength={300} value={row.item} onChange={e => setRow(i, { item: e.target.value })} />
                          ) : (
                            row.item
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          {editable ? (
                            <Select
                              value={row.response || UNANSWERED}
                              disabled={!!action}
                              onValueChange={v => setRow(i, { response: v === UNANSWERED ? "" : (v as AuditResponse) })}
                            >
                              <SelectTrigger aria-label={`Item ${i + 1} response`} title={action ? "Stays non-compliant while it has a corrective action" : undefined}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={UNANSWERED}>Not answered</SelectItem>
                                {(Object.keys(AUDIT_RESPONSE_LABELS) as AuditResponse[]).map(r => (
                                  <SelectItem key={r} value={r}>{AUDIT_RESPONSE_LABELS[r]}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <ResponseBadge response={row.response || undefined} />
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          {editable ? (
                            <Input aria-label={`Item ${i + 1} observation`} maxLength={1000} value={row.observation ?? ""} onChange={e => setRow(i, { observation: e.target.value })} />
                          ) : (
                            row.observation ? <span className="whitespace-pre-wrap text-sm">{row.observation}</span> : <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="align-top text-sm">
                          {action ? (
                            <div className="space-y-1">
                              <p className="whitespace-pre-wrap">{action.description}</p>
                              <p className="text-xs text-muted-foreground">{personName(action.owner)} · due {formatDay(action.dueDate)}</p>
                              <div className="flex flex-wrap items-center gap-2">
                                <ActionStatusBadge status={action.status} dueDate={action.dueDate} />
                                {(mine || canManage) && (
                                  <Button variant="outline" size="sm" className="h-7" onClick={() => toggleAction(row._id!, action.status === "done")}>
                                    {action.status === "done" ? "Reopen" : "Mark done"}
                                  </Button>
                                )}
                                {canManage && action.status === "open" && (
                                  <Button variant="ghost" size="sm" className="h-7" disabled={dirty} onClick={() => setActionItem(row._id!)}>
                                    Replace
                                  </Button>
                                )}
                              </div>
                            </div>
                          ) : stored?.response === "non_compliant" && canManage ? (
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              disabled={dirty}
                              title={dirty ? "Save the checklist first" : undefined}
                              onClick={() => setActionItem(row._id!)}
                            >
                              <Plus className="h-3.5 w-3.5" /> Raise action
                            </Button>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        {editable && (
                          <TableCell className="align-top">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remove item ${i + 1}`}
                              disabled={!!action || hasPhotos}
                              title={action ? "An item with a corrective action stays" : hasPhotos ? "Remove its photos first" : undefined}
                              onClick={() => setDraft(prev => prev.filter((_, j) => j !== i))}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {editable && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => setDraft(prev => [...prev, { category: prev[prev.length - 1]?.category ?? "", item: "", response: "", observation: "" }])}
            >
              <Plus className="h-4 w-4" /> Add item
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Observation photos</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {canManage && photos.length < MAX_PHOTOS && items.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Label className="text-sm">Next photo shows</Label>
              <Select value={photoItem} onValueChange={setPhotoItem}>
                <SelectTrigger className="w-[320px]" aria-label="Checklist item the photo shows"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={GENERAL}>General observation</SelectItem>
                  {items.map((item, i) => (
                    <SelectItem key={item._id} value={item._id!}>{i + 1}. {item.item}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <PhotoGallery
            photos={photos}
            urlFor={photoId => safetyAPI.auditPhotoUrl(id, photoId)}
            labelFor={itemLabel}
            onUpload={canManage
              ? async file => accept(await safetyAPI.uploadAuditPhoto(id, file, photoItem === GENERAL ? undefined : photoItem), false)
              : undefined}
            max={MAX_PHOTOS}
          />
        </CardContent>
      </Card>

      <AuditFormDialog
        open={editing}
        audit={audit}
        onClose={() => setEditing(false)}
        onSaved={next => { accept(next, false); setEditing(false); }}
      />
      <AuditActionDialog
        open={actionItem !== null}
        audit={audit}
        itemId={actionItem}
        onClose={() => setActionItem(null)}
        onSaved={next => { accept(next, false); setActionItem(null); }}
      />
    </div>
  );
}
