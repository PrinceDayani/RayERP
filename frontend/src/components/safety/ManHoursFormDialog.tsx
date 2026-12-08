"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { errorMessage, todayInput, type PickerOption } from "@/lib/api/qualityAPI";
import { safetyAPI, type ManHoursEntry } from "@/lib/api/safetyAPI";
import { projectOption, searchProjects } from "./pickers";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

interface ManHoursFormDialogProps {
  open: boolean;
  /** The entry to change; absent to add a month. */
  entry?: ManHoursEntry | null;
  onClose: () => void;
  onSaved: (entry: ManHoursEntry) => void;
}

/** One entry per project and month; saving a month that already has one replaces it. */
export function ManHoursFormDialog({ open, entry, onClose, onSaved }: ManHoursFormDialogProps) {
  const [project, setProject] = useState<PickerOption | null>(null);
  const [month, setMonth] = useState("");
  const [manHours, setManHours] = useState("");
  const [averageWorkers, setAverageWorkers] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProject(projectOption(entry?.project));
    setMonth(entry?.month ?? todayInput().slice(0, 7));
    setManHours(entry ? String(entry.manHours) : "");
    setAverageWorkers(entry?.averageWorkers !== undefined && entry?.averageWorkers !== null ? String(entry.averageWorkers) : "");
    setNotes(entry?.notes ?? "");
  }, [open, entry]);

  const save = async () => {
    if (!project) return toast.error("Choose the project");
    if (!MONTH.test(month)) return toast.error("Choose the month");
    if (manHours === "" || !(Number(manHours) >= 0)) return toast.error("Enter the man-hours worked");
    setSaving(true);
    try {
      const saved = await safetyAPI.saveManHours({
        project: project.id,
        month,
        manHours,
        averageWorkers: averageWorkers === "" ? undefined : averageWorkers,
        notes: notes.trim(),
      });
      toast.success("Man-hours saved");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the man-hours"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{entry ? "Change man-hours" : "Enter man-hours"}</DialogTitle>
          <DialogDescription>Hours worked by everyone on the project in the month, for LTIFR.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project *</Label>
            <SearchPicker value={project} onChange={setProject} search={searchProjects} disabled={!!entry} placeholder="Choose the project" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mh-month">Month *</Label>
            <Input id="mh-month" type="month" disabled={!!entry} value={month} onChange={e => setMonth(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mh-hours">Man-hours *</Label>
            <Input id="mh-hours" type="number" min={0} step="0.5" inputMode="decimal" value={manHours} onChange={e => setManHours(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mh-workers">Average workers</Label>
            <Input id="mh-workers" type="number" min={0} step={1} value={averageWorkers} onChange={e => setAverageWorkers(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="mh-notes">Notes</Label>
            <Textarea id="mh-notes" rows={2} maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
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
