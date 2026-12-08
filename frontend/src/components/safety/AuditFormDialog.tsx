"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { useAuth } from "@/contexts/AuthContext";
import { dayInput, errorMessage, todayInput, type PickerOption } from "@/lib/api/qualityAPI";
import { AUDIT_TYPE_LABELS, safetyAPI, type AuditType, type SafetyAudit } from "@/lib/api/safetyAPI";
import { personOption, projectOption, searchProjectPeople, searchProjects } from "./pickers";

interface ItemDraft { category: string; item: string }

interface AuditFormDialogProps {
  open: boolean;
  /** The draft audit whose details to edit (its checklist is edited on the page); absent to start a new audit. */
  audit?: SafetyAudit | null;
  onClose: () => void;
  onSaved: (audit: SafetyAudit) => void;
}

export function AuditFormDialog({ open, audit, onClose, onSaved }: AuditFormDialogProps) {
  const { user } = useAuth();
  const [project, setProject] = useState<PickerOption | null>(null);
  const [type, setType] = useState<AuditType>("audit");
  const [title, setTitle] = useState("");
  const [auditDate, setAuditDate] = useState("");
  const [area, setArea] = useState("");
  const [auditor, setAuditor] = useState<PickerOption | null>(null);
  const [summary, setSummary] = useState("");
  const [items, setItems] = useState<ItemDraft[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (audit) {
      setProject(projectOption(audit.project));
      setType(audit.type);
      setTitle(audit.title);
      setAuditDate(dayInput(audit.auditDate));
      setArea(audit.area ?? "");
      setAuditor(personOption(audit.auditor));
      setSummary(audit.summary ?? "");
      setItems([]);
    } else {
      setProject(null);
      setType("audit");
      setTitle("");
      setAuditDate(todayInput());
      setArea("");
      setAuditor(user ? { id: user._id, label: user.name } : null);
      setSummary("");
      setItems([{ category: "", item: "" }]);
    }
  }, [open, audit, user]);

  const setItem = (index: number, patch: Partial<ItemDraft>) =>
    setItems(prev => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));

  const save = async () => {
    if (!project) return toast.error("Choose the project");
    if (!title.trim()) return toast.error("Give the audit a title");
    if (!auditDate) return toast.error("Give the audit date");
    setSaving(true);
    try {
      const details = {
        type,
        title: title.trim(),
        auditDate,
        area: area.trim(),
        summary: summary.trim(),
        auditor: auditor?.id ?? user?._id ?? "",
      };
      const saved = audit
        ? await safetyAPI.updateAudit(audit._id, details)
        : await safetyAPI.createAudit({
            ...details,
            project: project.id,
            items: items
              .filter(it => it.item.trim())
              .map(it => ({ category: it.category.trim() || undefined, item: it.item.trim() })),
          });
      toast.success(audit ? "Audit updated" : "Audit started");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the audit"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{audit ? `Edit ${audit.auditNumber}` : "New safety audit or inspection"}</DialogTitle>
          <DialogDescription>
            {audit ? "Answer the checklist on the audit page." : "List the checklist items now or add them on the audit page; answer them while on site."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project *</Label>
            <SearchPicker value={project} onChange={setProject} search={searchProjects} disabled={!!audit} placeholder="Choose the project" />
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={type} onValueChange={v => setType(v as AuditType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(AUDIT_TYPE_LABELS) as AuditType[]).map(t => <SelectItem key={t} value={t}>{AUDIT_TYPE_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-date">Date *</Label>
            <Input id="af-date" type="date" value={auditDate} onChange={e => setAuditDate(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="af-title">Title *</Label>
            <Input id="af-title" maxLength={200} value={title} onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-area">Area</Label>
            <Input id="af-area" maxLength={200} value={area} onChange={e => setArea(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Auditor</Label>
            <SearchPicker
              value={auditor}
              onChange={setAuditor}
              search={project ? searchProjectPeople(project.id) : async () => []}
              reloadKey={project?.id}
              disabled={!project}
              placeholder={project ? "Me" : "Choose the project first"}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="af-summary">Summary</Label>
            <Textarea id="af-summary" rows={3} maxLength={2000} value={summary} onChange={e => setSummary(e.target.value)} />
          </div>
        </div>

        {!audit && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Checklist</Label>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setItems(prev => [...prev, { category: prev[prev.length - 1]?.category ?? "", item: "" }])}>
                <Plus className="h-4 w-4" /> Add item
              </Button>
            </div>
            {items.map((it, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[180px_1fr_auto]">
                <Input aria-label={`Item ${i + 1} category`} placeholder="Category" maxLength={100} value={it.category} onChange={e => setItem(i, { category: e.target.value })} />
                <Input aria-label={`Item ${i + 1}`} placeholder="What is checked" maxLength={300} value={it.item} onChange={e => setItem(i, { item: e.target.value })} />
                <Button variant="ghost" size="icon" aria-label={`Remove item ${i + 1}`} onClick={() => setItems(prev => prev.filter((_, j) => j !== i))}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {audit ? "Save" : "Start audit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface AuditActionDialogProps {
  open: boolean;
  audit: SafetyAudit;
  itemId: string | null;
  onClose: () => void;
  onSaved: (audit: SafetyAudit) => void;
}

/** Corrective action on a non-compliant checklist item, with an owner from the project and a due date. */
export function AuditActionDialog({ open, audit, itemId, onClose, onSaved }: AuditActionDialogProps) {
  const item = audit.items?.find(i => i._id === itemId);
  const [description, setDescription] = useState("");
  const [owner, setOwner] = useState<PickerOption | null>(null);
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDescription(item?.action?.description ?? "");
    setOwner(personOption(item?.action?.owner));
    setDueDate(dayInput(item?.action?.dueDate));
    // item is derived from audit and itemId
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, itemId]);

  const save = async () => {
    if (!itemId) return;
    if (!description.trim() || !owner || !dueDate) return toast.error("Give the action, its owner and a due date");
    setSaving(true);
    try {
      const saved = await safetyAPI.raiseAuditAction(audit._id, itemId, { description: description.trim(), owner: owner.id, dueDate });
      toast.success("Corrective action raised");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not raise the corrective action"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{item?.action ? "Replace corrective action" : "Raise corrective action"}</DialogTitle>
          <DialogDescription>{item?.item}</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="aa-description">Action *</Label>
            <Textarea id="aa-description" rows={3} maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Owner *</Label>
              <SearchPicker
                value={owner}
                onChange={setOwner}
                search={searchProjectPeople(audit.project._id)}
                reloadKey={audit.project._id}
                placeholder="Who will do it"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="aa-due">Due date *</Label>
              <Input id="aa-due" type="date" min={todayInput()} value={dueDate} onChange={e => setDueDate(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save action
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
