"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchPicker } from "./SearchPicker";
import { projectOption, searchQualityProjects } from "./pickers";
import {
  INSPECTION_TYPE_LABELS, ITP_STATUS_LABELS, errorMessage, qualityAPI,
  type InspectionType, type Itp, type ItpCheckpoint, type ItpInput, type ItpStatus, type PickerOption
} from "@/lib/api/qualityAPI";

interface ItpFormDialogProps {
  open: boolean;
  itp?: Itp | null;
  onClose: () => void;
  onSaved: (itp: Itp) => void;
}

const emptyCheckpoint = (): ItpCheckpoint => ({ name: "", acceptanceCriteria: "", inspectionType: "witness", responsibleParty: "", reference: "" });

const boqOption = (itp?: Itp | null): PickerOption | null =>
  itp?.boqItem ? { id: `${itp.boqItem.boq}:${itp.boqItem.itemId}`, label: `${itp.boqItem.itemCode} ${itp.boqItem.description}` } : null;

/** Create or edit an Inspection & Test Plan with its checkpoints. */
export function ItpFormDialog({ open, itp, onClose, onSaved }: ItpFormDialogProps) {
  const [project, setProject] = useState<PickerOption | null>(null);
  const [title, setTitle] = useState("");
  const [activity, setActivity] = useState("");
  const [specification, setSpecification] = useState("");
  const [status, setStatus] = useState<ItpStatus>("draft");
  const [boq, setBoq] = useState<PickerOption | null>(null);
  const [boqChanged, setBoqChanged] = useState(false);
  const [checkpoints, setCheckpoints] = useState<ItpCheckpoint[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProject(projectOption(itp?.project));
    setTitle(itp?.title ?? "");
    setActivity(itp?.activity ?? "");
    setSpecification(itp?.specification ?? "");
    setStatus(itp?.status ?? "draft");
    setBoq(boqOption(itp));
    setBoqChanged(false);
    setCheckpoints(itp?.checkpoints.length ? itp.checkpoints.map(c => ({ ...c, reference: c.reference ?? "" })) : [emptyCheckpoint()]);
  }, [open, itp]);

  const setCheckpoint = (index: number, patch: Partial<ItpCheckpoint>) =>
    setCheckpoints(list => list.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  const move = (index: number, by: number) =>
    setCheckpoints(list => {
      const next = [...list];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });

  const save = async () => {
    if (!itp && !project) {
      toast.error("Choose the project");
      return;
    }
    setSaving(true);
    try {
      const [boqId, itemId] = boq ? boq.id.split(":") : [];
      const input: Partial<ItpInput> = {
        title,
        activity,
        specification,
        status,
        checkpoints: checkpoints
          .filter(c => c._id || c.name.trim() || c.acceptanceCriteria.trim() || c.responsibleParty.trim())
          .map(({ _id, name, acceptanceCriteria, inspectionType, responsibleParty, reference }) => ({
            ...(_id ? { _id } : {}), name, acceptanceCriteria, inspectionType, responsibleParty, reference,
          })),
      };
      if (!itp || boqChanged) input.boqItem = boq ? { boq: boqId, itemId } : null;
      const saved = itp
        ? await qualityAPI.updateItp(itp._id, input)
        : await qualityAPI.createItp({ ...(input as ItpInput), project: project!.id });
      toast.success(itp ? "ITP updated" : "ITP created");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the ITP"));
    } finally {
      setSaving(false);
    }
  };

  const projectId = itp?.project._id ?? project?.id;

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{itp ? `Edit ${itp.itpNumber}` : "New inspection & test plan"}</DialogTitle>
          <DialogDescription>
            One plan per activity. Inspections are requested against its checkpoints once the plan is active.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project *</Label>
            <SearchPicker
              value={project}
              onChange={value => { setProject(value); setBoq(null); setBoqChanged(true); }}
              search={searchQualityProjects}
              placeholder="Choose a project"
              disabled={!!itp}
              clearable={!itp}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="itp-title">Title *</Label>
            <Input id="itp-title" value={title} maxLength={200} onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="itp-activity">Activity *</Label>
            <Input id="itp-activity" value={activity} maxLength={200} placeholder="e.g. RCC slab casting" onChange={e => setActivity(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="itp-spec">Specification</Label>
            <Input id="itp-spec" value={specification} maxLength={300} placeholder="e.g. IS 456, MoRTH 1700" onChange={e => setSpecification(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={v => setStatus(v as ItpStatus)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(ITP_STATUS_LABELS) as ItpStatus[]).map(s => <SelectItem key={s} value={s}>{ITP_STATUS_LABELS[s]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>BOQ item</Label>
            <SearchPicker
              value={boq}
              onChange={value => { setBoq(value); setBoqChanged(true); }}
              search={q =>
                projectId
                  ? qualityAPI.boqItems(projectId, q).then(items =>
                      items.map(i => ({ id: `${i.boq}:${i.itemId}`, label: `${i.itemCode} ${i.description}`, detail: i.unit })))
                  : Promise.resolve([])
              }
              reloadKey={projectId}
              disabled={!projectId}
              placeholder={projectId ? "Not linked to a BOQ item" : "Choose the project first"}
            />
            <p className="text-xs text-muted-foreground">From the project&apos;s latest BOQ, for reference only. The BOQ is not changed.</p>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-semibold">Checkpoints</Label>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCheckpoints(list => [...list, emptyCheckpoint()])}>
              <Plus className="h-4 w-4" /> Add checkpoint
            </Button>
          </div>
          {checkpoints.length === 0 && <p className="text-sm text-muted-foreground">No checkpoints. An active plan needs at least one.</p>}
          {checkpoints.map((c, i) => (
            <div key={c._id ?? `new-${i}`} className="space-y-3 rounded-md border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-muted-foreground">Checkpoint {i + 1}</span>
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" aria-label="Move down" disabled={i === checkpoints.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Remove checkpoint"
                    title={c._id ? "Checkpoints with inspections cannot be removed" : undefined}
                    onClick={() => setCheckpoints(list => list.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Name *</Label>
                  <Input value={c.name} maxLength={200} placeholder="e.g. Reinforcement before casting" onChange={e => setCheckpoint(i, { name: e.target.value })} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label>Inspection type</Label>
                    <Select value={c.inspectionType} onValueChange={v => setCheckpoint(i, { inspectionType: v as InspectionType })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(Object.keys(INSPECTION_TYPE_LABELS) as InspectionType[]).map(t => (
                          <SelectItem key={t} value={t}>{INSPECTION_TYPE_LABELS[t]}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Responsible *</Label>
                    <Input value={c.responsibleParty} maxLength={120} placeholder="e.g. Contractor QC" onChange={e => setCheckpoint(i, { responsibleParty: e.target.value })} />
                  </div>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Acceptance criteria *</Label>
                  <Textarea rows={2} value={c.acceptanceCriteria} maxLength={1000} onChange={e => setCheckpoint(i, { acceptanceCriteria: e.target.value })} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Reference</Label>
                  <Input value={c.reference ?? ""} maxLength={200} placeholder="Clause, drawing or method statement" onChange={e => setCheckpoint(i, { reference: e.target.value })} />
                </div>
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
