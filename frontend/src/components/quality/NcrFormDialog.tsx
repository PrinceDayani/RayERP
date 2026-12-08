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
import { SearchPicker } from "./SearchPicker";
import { personOption, projectOption, searchQualityPeople, searchQualityProjects } from "./pickers";
import {
  NCR_ACTION_TYPE_LABELS, NCR_SEVERITY_LABELS, dayInput, errorMessage, qualityAPI,
  type Ncr, type NcrActionType, type NcrInput, type NcrSeverity, type PickerOption
} from "@/lib/api/qualityAPI";

interface NcrFormDialogProps {
  open: boolean;
  ncr?: Ncr | null;
  onClose: () => void;
  onSaved: (ncr: Ncr) => void;
}

type ActionDraft = { _id?: string; type: NcrActionType; description: string; owner: PickerOption | null; dueDate: string; done?: boolean };

const emptyAction = (type: NcrActionType = "corrective"): ActionDraft => ({ type, description: "", owner: null, dueDate: "" });

/** Raise an NCR from an observation or audit, or edit one that is not closed. */
export function NcrFormDialog({ open, ncr, onClose, onSaved }: NcrFormDialogProps) {
  const [project, setProject] = useState<PickerOption | null>(null);
  const [source, setSource] = useState<"observation" | "audit">("observation");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [severity, setSeverity] = useState<NcrSeverity>("major");
  const [rootCause, setRootCause] = useState("");
  const [actions, setActions] = useState<ActionDraft[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProject(projectOption(ncr?.project));
    setSource("observation");
    setTitle(ncr?.title ?? "");
    setDescription(ncr?.description ?? "");
    setLocation(ncr?.location ?? "");
    setSeverity(ncr?.severity ?? "major");
    setRootCause(ncr?.rootCause ?? "");
    setActions(
      ncr
        ? ncr.actions.map(a => ({ _id: a._id, type: a.type, description: a.description, owner: personOption(a.owner), dueDate: dayInput(a.dueDate), done: a.status === "done" }))
        : []
    );
  }, [open, ncr]);

  const setAction = (index: number, patch: Partial<ActionDraft>) => setActions(list => list.map((a, i) => (i === index ? { ...a, ...patch } : a)));

  const save = async () => {
    if (!ncr && !project) {
      toast.error("Choose the project");
      return;
    }
    if (actions.some(a => !a.owner)) {
      toast.error("Choose an owner for every action");
      return;
    }
    setSaving(true);
    try {
      const input: NcrInput = {
        title, description, location, severity, rootCause,
        actions: actions.map(a => ({ ...(a._id ? { _id: a._id } : {}), type: a.type, description: a.description, owner: a.owner!.id, dueDate: a.dueDate })),
      };
      const saved = ncr ? await qualityAPI.updateNcr(ncr._id, input) : await qualityAPI.createNcr({ ...input, project: project!.id, source });
      toast.success(ncr ? "NCR updated" : `${saved.ncrNumber} raised`);
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the NCR"));
    } finally {
      setSaving(false);
    }
  };

  const projectId = ncr?.project._id ?? project?.id;

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{ncr ? `Edit ${ncr.ncrNumber}` : "Raise NCR"}</DialogTitle>
          <DialogDescription>
            Action owners are notified, and reminded daily once an action is past its due date.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Project *</Label>
            <SearchPicker
              value={project}
              onChange={value => { setProject(value); setActions(list => list.map(a => ({ ...a, owner: null }))); }}
              search={searchQualityProjects}
              placeholder="Choose a project"
              disabled={!!ncr}
              clearable={!ncr}
            />
          </div>
          {!ncr && (
            <div className="space-y-1.5">
              <Label>Source</Label>
              <Select value={source} onValueChange={v => setSource(v as "observation" | "audit")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="observation">Observation</SelectItem>
                  <SelectItem value="audit">Audit</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ncr-title">Title *</Label>
            <Input id="ncr-title" value={title} maxLength={200} onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ncr-description">Description *</Label>
            <Textarea id="ncr-description" rows={4} maxLength={4000} value={description} onChange={e => setDescription(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ncr-location">Location</Label>
            <Input id="ncr-location" value={location} maxLength={200} onChange={e => setLocation(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Severity *</Label>
            <Select value={severity} onValueChange={v => setSeverity(v as NcrSeverity)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(NCR_SEVERITY_LABELS) as NcrSeverity[]).map(s => <SelectItem key={s} value={s}>{NCR_SEVERITY_LABELS[s]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ncr-root">Root cause</Label>
            <Textarea id="ncr-root" rows={2} maxLength={2000} value={rootCause} onChange={e => setRootCause(e.target.value)} />
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Label className="text-sm font-semibold">Corrective and preventive actions</Label>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setActions(list => [...list, emptyAction("corrective")])}>
                <Plus className="h-4 w-4" /> Corrective
              </Button>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setActions(list => [...list, emptyAction("preventive")])}>
                <Plus className="h-4 w-4" /> Preventive
              </Button>
            </div>
          </div>
          {actions.length === 0 && (
            <p className="text-sm text-muted-foreground">No actions yet. At least one corrective action is needed before the NCR can move to action taken.</p>
          )}
          {actions.map((a, i) => (
            <div key={a._id ?? `new-${i}`} className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
              <div className="flex items-center justify-between gap-2 sm:col-span-2">
                <Select value={a.type} onValueChange={v => setAction(i, { type: v as NcrActionType })}>
                  <SelectTrigger className="w-[160px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(NCR_ACTION_TYPE_LABELS) as NcrActionType[]).map(t => <SelectItem key={t} value={t}>{NCR_ACTION_TYPE_LABELS[t]}</SelectItem>)}
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-2">
                  {a.done && <span className="text-xs text-muted-foreground">Done</span>}
                  <Button variant="ghost" size="icon" aria-label="Remove action" onClick={() => setActions(list => list.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Action *</Label>
                <Textarea rows={2} maxLength={1000} value={a.description} onChange={e => setAction(i, { description: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Owner *</Label>
                <SearchPicker
                  value={a.owner}
                  onChange={owner => setAction(i, { owner })}
                  search={projectId ? searchQualityPeople(projectId) : () => Promise.resolve([])}
                  reloadKey={projectId}
                  disabled={!projectId}
                  placeholder={projectId ? "Choose the owner" : "Choose the project first"}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Due date *</Label>
                <Input type="date" value={a.dueDate} onChange={e => setAction(i, { dueDate: e.target.value })} />
              </div>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
