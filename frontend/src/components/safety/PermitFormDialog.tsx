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
import { dateTimeInput, errorMessage, toIso, type PickerOption } from "@/lib/api/qualityAPI";
import { PERMIT_TYPE_LABELS, safetyAPI, type Permit, type PermitType } from "@/lib/api/safetyAPI";
import { personOption, projectOption, searchProjectPeople, searchProjects } from "./pickers";

interface PermitFormDialogProps {
  open: boolean;
  /** The permit to edit (still requested); absent to request a new one. */
  permit?: Permit | null;
  onClose: () => void;
  onSaved: (permit: Permit) => void;
}

export function PermitFormDialog({ open, permit, onClose, onSaved }: PermitFormDialogProps) {
  const [project, setProject] = useState<PickerOption | null>(null);
  const [type, setType] = useState<PermitType>("hot_work");
  const [location, setLocation] = useState("");
  const [workDescription, setWorkDescription] = useState("");
  const [validFrom, setValidFrom] = useState("");
  const [validTo, setValidTo] = useState("");
  const [receiver, setReceiver] = useState<PickerOption | null>(null);
  const [workerCount, setWorkerCount] = useState("");
  const [precautions, setPrecautions] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (permit) {
      setProject(projectOption(permit.project));
      setType(permit.type);
      setLocation(permit.location);
      setWorkDescription(permit.workDescription);
      setValidFrom(dateTimeInput(permit.validFrom));
      setValidTo(dateTimeInput(permit.validTo));
      setReceiver(personOption(permit.receiver));
      setWorkerCount(permit.workerCount ? String(permit.workerCount) : "");
      setPrecautions((permit.precautions || []).map(p => p.item));
    } else {
      const start = new Date();
      start.setMinutes(0, 0, 0);
      start.setHours(start.getHours() + 1);
      const end = new Date(start.getTime() + 8 * 60 * 60 * 1000);
      setProject(null);
      setType("hot_work");
      setLocation("");
      setWorkDescription("");
      setValidFrom(dateTimeInput(start.toISOString()));
      setValidTo(dateTimeInput(end.toISOString()));
      setReceiver(null);
      setWorkerCount("");
      setPrecautions([""]);
    }
  }, [open, permit]);

  const save = async () => {
    const items = precautions.map(p => p.trim()).filter(Boolean);
    if (!project) return toast.error("Choose the project");
    if (!receiver) return toast.error("Choose the permit receiver");
    if (!location.trim() || !workDescription.trim()) return toast.error("Give the location and the work to be done");
    if (!validFrom || !validTo) return toast.error("Give the validity window");
    if (!items.length) return toast.error("List the precautions to be in place");
    setSaving(true);
    try {
      const input = {
        type,
        location: location.trim(),
        workDescription: workDescription.trim(),
        validFrom: toIso(validFrom),
        validTo: toIso(validTo),
        receiver: receiver.id,
        // An emptied field on an edit is sent as '' so the backend clears the stored count.
        workerCount: workerCount || (permit ? "" : undefined),
        precautions: items,
      };
      // Re-sending the list clears the ticks, so an unchanged list is left out of an edit.
      const unchanged = !!permit && items.join("\n") === (permit.precautions || []).map(p => p.item).join("\n");
      const saved = permit
        ? await safetyAPI.updatePermit(permit._id, unchanged ? { ...input, precautions: undefined } : input)
        : await safetyAPI.requestPermit({ ...input, project: project.id });
      toast.success(permit ? "Permit updated" : "Permit requested");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the permit"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{permit ? `Edit ${permit.ptwNumber}` : "Request permit to work"}</DialogTitle>
          <DialogDescription>A safety manager approves the permit. The work starts once every precaution is checked.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project *</Label>
            <SearchPicker
              value={project}
              onChange={v => { setProject(v); setReceiver(null); }}
              search={searchProjects}
              disabled={!!permit}
              placeholder="Choose the project"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Permit type *</Label>
            <Select value={type} onValueChange={v => setType(v as PermitType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(PERMIT_TYPE_LABELS) as PermitType[]).map(t => <SelectItem key={t} value={t}>{PERMIT_TYPE_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-location">Location *</Label>
            <Input id="pf-location" maxLength={200} value={location} onChange={e => setLocation(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="pf-work">Work to be done *</Label>
            <Textarea id="pf-work" rows={3} maxLength={2000} value={workDescription} onChange={e => setWorkDescription(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-from">Valid from *</Label>
            <Input id="pf-from" type="datetime-local" value={validFrom} onChange={e => setValidFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-to">Valid to *</Label>
            <Input id="pf-to" type="datetime-local" min={validFrom || undefined} value={validTo} onChange={e => setValidTo(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Permit receiver *</Label>
            <SearchPicker
              value={receiver}
              onChange={setReceiver}
              search={project ? searchProjectPeople(project.id) : async () => []}
              reloadKey={project?.id}
              disabled={!project}
              placeholder={project ? "Who carries out the work" : "Choose the project first"}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pf-workers">Workers</Label>
            <Input id="pf-workers" type="number" min={1} max={1000} step={1} value={workerCount} onChange={e => setWorkerCount(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Precautions checklist *</Label>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setPrecautions(prev => [...prev, ""])}>
              <Plus className="h-4 w-4" /> Add line
            </Button>
          </div>
          {precautions.length === 0 && <p className="text-sm text-muted-foreground">No precautions listed.</p>}
          {precautions.map((item, i) => (
            <div key={i} className="flex gap-2">
              <Input
                aria-label={`Precaution ${i + 1}`}
                maxLength={300}
                value={item}
                onChange={e => setPrecautions(prev => prev.map((p, j) => (j === i ? e.target.value : p)))}
              />
              <Button variant="ghost" size="icon" aria-label={`Remove precaution ${i + 1}`} onClick={() => setPrecautions(prev => prev.filter((_, j) => j !== i))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {permit && <p className="text-xs text-muted-foreground">Changing the list clears any ticks already made.</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {permit ? "Save" : "Request permit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
