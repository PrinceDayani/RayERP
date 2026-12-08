"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchPicker } from "./SearchPicker";
import { searchQualityPeople } from "./pickers";
import {
  INSPECTION_TYPE_LABELS, errorMessage, qualityAPI, toIso,
  type Inspection, type Itp, type PickerOption
} from "@/lib/api/qualityAPI";

interface InspectionFormDialogProps {
  open: boolean;
  /** Fixes the plan (and optionally the checkpoint) when raised from an ITP. */
  itp?: Itp | null;
  checkpointId?: string;
  onClose: () => void;
  onSaved: (inspection: Inspection) => void;
}

/** Raise a request for inspection against a checkpoint of an active ITP. */
export function InspectionFormDialog({ open, itp: fixedItp, checkpointId: fixedCheckpoint, onClose, onSaved }: InspectionFormDialogProps) {
  const found = useRef(new Map<string, Itp>());
  const [itp, setItp] = useState<Itp | null>(null);
  const [itpOption, setItpOption] = useState<PickerOption | null>(null);
  const [checkpointId, setCheckpointId] = useState("");
  const [location, setLocation] = useState("");
  const [chainage, setChainage] = useState("");
  const [requestedFor, setRequestedFor] = useState("");
  const [inspector, setInspector] = useState<PickerOption | null>(null);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setItp(fixedItp ?? null);
    setItpOption(fixedItp ? { id: fixedItp._id, label: `${fixedItp.itpNumber} ${fixedItp.title}` } : null);
    setCheckpointId(fixedCheckpoint ?? "");
    setLocation("");
    setChainage("");
    setRequestedFor("");
    setInspector(null);
    setNotes("");
  }, [open, fixedItp, fixedCheckpoint]);

  const searchItps = async (q: string) => {
    const { rows } = await qualityAPI.itps({ status: "active", q, limit: 50 });
    rows.forEach(r => found.current.set(r._id, r));
    return rows.map(r => ({ id: r._id, label: `${r.itpNumber} ${r.title}`, detail: r.project?.name }));
  };

  const chooseItp = (option: PickerOption | null) => {
    setItpOption(option);
    setItp(option ? found.current.get(option.id) ?? null : null);
    setCheckpointId("");
    setInspector(null);
  };

  const save = async () => {
    if (!itp || !checkpointId) {
      toast.error("Choose the ITP and checkpoint");
      return;
    }
    setSaving(true);
    try {
      const saved = await qualityAPI.createInspection({
        itp: itp._id,
        checkpointId,
        location,
        chainage,
        requestedFor: toIso(requestedFor),
        inspector: inspector?.id ?? "",
        notes,
      });
      toast.success(`Inspection ${saved.rfiNumber} requested`);
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not raise the inspection request"));
    } finally {
      setSaving(false);
    }
  };

  const checkpoint = itp?.checkpoints.find(c => c._id === checkpointId);
  const projectId = itp?.project?._id;

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Request inspection</DialogTitle>
          <DialogDescription>The inspector named here records the result. Leave it blank for any quality inspector on the project.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Inspection & test plan *</Label>
            <SearchPicker value={itpOption} onChange={chooseItp} search={searchItps} placeholder="Choose an active ITP" disabled={!!fixedItp} clearable={!fixedItp} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Checkpoint *</Label>
            <Select value={checkpointId} onValueChange={setCheckpointId} disabled={!itp}>
              <SelectTrigger><SelectValue placeholder={itp ? "Choose a checkpoint" : "Choose the ITP first"} /></SelectTrigger>
              <SelectContent>
                {(itp?.checkpoints ?? []).map(c => (
                  <SelectItem key={c._id} value={c._id!}>
                    {c.sequence ? `${c.sequence}. ` : ""}{c.name} ({INSPECTION_TYPE_LABELS[c.inspectionType]})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {checkpoint && <p className="text-xs text-muted-foreground">Acceptance: {checkpoint.acceptanceCriteria}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rfi-location">Location *</Label>
            <Input id="rfi-location" value={location} maxLength={200} placeholder="e.g. Block B, 3rd floor slab" onChange={e => setLocation(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rfi-chainage">Chainage</Label>
            <Input id="rfi-chainage" value={chainage} maxLength={100} placeholder="e.g. Km 12+300 to 12+450" onChange={e => setChainage(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rfi-when">Requested for *</Label>
            <Input id="rfi-when" type="datetime-local" value={requestedFor} onChange={e => setRequestedFor(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Inspector</Label>
            <SearchPicker
              value={inspector}
              onChange={setInspector}
              search={projectId ? searchQualityPeople(projectId) : () => Promise.resolve([])}
              reloadKey={projectId}
              disabled={!projectId}
              placeholder="Any quality inspector"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rfi-notes">Notes</Label>
            <Textarea id="rfi-notes" rows={3} value={notes} maxLength={1000} onChange={e => setNotes(e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
