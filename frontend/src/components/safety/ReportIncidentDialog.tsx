"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { dateTimeInput, errorMessage, toIso, type PickerOption } from "@/lib/api/qualityAPI";
import {
  INCIDENT_CATEGORY_LABELS, INCIDENT_SEVERITY_LABELS, safetyAPI,
  type Incident, type IncidentCategory, type IncidentSeverity
} from "@/lib/api/safetyAPI";
import { searchProjects } from "./pickers";

const MAX_AGE_DAYS = 30;

interface ReportIncidentDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: (incident: Incident) => void;
}

/** Reports a hazard or incident from the web, escalated like a field-app report. */
export function ReportIncidentDialog({ open, onClose, onSaved }: ReportIncidentDialogProps) {
  const [category, setCategory] = useState<IncidentCategory>("hazard");
  const [severity, setSeverity] = useState<IncidentSeverity>("medium");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [project, setProject] = useState<PickerOption | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCategory("hazard");
    setSeverity("medium");
    setDescription("");
    setOccurredAt(dateTimeInput(new Date().toISOString()));
    setProject(null);
  }, [open]);

  const now = dateTimeInput(new Date().toISOString());
  const earliest = dateTimeInput(new Date(Date.now() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000).toISOString());

  const save = async () => {
    if (description.trim().length < 5) {
      toast.error("Describe what happened (at least 5 characters)");
      return;
    }
    setSaving(true);
    try {
      const incident = await safetyAPI.reportIncident({
        category,
        severity,
        description: description.trim(),
        occurredAt: toIso(occurredAt) || new Date().toISOString(),
        project: project?.id,
      });
      toast.success("Incident reported");
      onSaved(incident);
    } catch (error) {
      toast.error(errorMessage(error, "Could not report the incident"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Report incident</DialogTitle>
          <DialogDescription>The reporter&apos;s leader and management are told at once; high and critical reports are urgent.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Category *</Label>
            <Select value={category} onValueChange={v => setCategory(v as IncidentCategory)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(INCIDENT_CATEGORY_LABELS) as IncidentCategory[]).map(c => (
                  <SelectItem key={c} value={c}>{INCIDENT_CATEGORY_LABELS[c]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Severity *</Label>
            <Select value={severity} onValueChange={v => setSeverity(v as IncidentSeverity)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(INCIDENT_SEVERITY_LABELS) as IncidentSeverity[]).map(s => (
                  <SelectItem key={s} value={s}>{INCIDENT_SEVERITY_LABELS[s]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ri-when">When did it happen? *</Label>
            <Input id="ri-when" type="datetime-local" min={earliest} max={now} value={occurredAt} onChange={e => setOccurredAt(e.target.value)} />
            <p className="text-xs text-muted-foreground">Within the last {MAX_AGE_DAYS} days.</p>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project</Label>
            <SearchPicker value={project} onChange={setProject} search={searchProjects} placeholder="Not linked to a project" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ri-description">What happened? *</Label>
            <Textarea id="ri-description" rows={4} maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Report
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
