"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { dayInput, errorMessage, type PickerOption } from "@/lib/api/qualityAPI";
import {
  INCIDENT_CLASSIFICATION_LABELS, INCIDENT_SEVERITY_LABELS, LOST_TIME_CLASSIFICATIONS, safetyAPI,
  type Incident, type IncidentClassification, type IncidentSeverity
} from "@/lib/api/safetyAPI";
import { personOption, projectOption, searchProjectPeople, searchProjects } from "./pickers";

interface IncidentDialogProps {
  open: boolean;
  incident: Incident;
  onClose: () => void;
  onSaved: (incident: Incident) => void;
}

/** Safety team: classification, lost-time days, severity and the project. */
export function ClassifyIncidentDialog({ open, incident, onClose, onSaved }: IncidentDialogProps) {
  const [classification, setClassification] = useState<IncidentClassification | "">("");
  const [lostTimeDays, setLostTimeDays] = useState("");
  const [severity, setSeverity] = useState<IncidentSeverity>(incident.severity);
  const [project, setProject] = useState<PickerOption | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setClassification(incident.classification ?? "");
    setLostTimeDays(incident.lostTimeDays ? String(incident.lostTimeDays) : "");
    setSeverity(incident.severity);
    setProject(projectOption(incident.project));
  }, [open, incident]);

  const takesDays = classification !== "" && LOST_TIME_CLASSIFICATIONS.includes(classification);

  const save = async () => {
    if (!classification) {
      toast.error("Choose a classification");
      return;
    }
    if (classification === "lost_time" && !(Number(lostTimeDays) > 0)) {
      toast.error("Enter the days lost for a lost-time injury");
      return;
    }
    setSaving(true);
    try {
      const saved = await safetyAPI.classifyIncident(incident._id, {
        classification,
        lostTimeDays: takesDays && lostTimeDays !== "" ? lostTimeDays : undefined,
        severity,
        project: project?.id ?? "",
      });
      toast.success("Classification saved");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not classify the incident"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Classify incident</DialogTitle>
          <DialogDescription>Lost-time and fatal injuries count towards LTIFR.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Classification *</Label>
            <Select value={classification} onValueChange={v => setClassification(v as IncidentClassification)}>
              <SelectTrigger><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>
                {(Object.keys(INCIDENT_CLASSIFICATION_LABELS) as IncidentClassification[]).map(c => (
                  <SelectItem key={c} value={c}>{INCIDENT_CLASSIFICATION_LABELS[c]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ci-days">Lost-time days{classification === "lost_time" ? " *" : ""}</Label>
            <Input
              id="ci-days"
              type="number"
              min={0}
              max={6000}
              step={1}
              disabled={!takesDays}
              value={takesDays ? lostTimeDays : ""}
              onChange={e => setLostTimeDays(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Severity</Label>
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
            <Label>Project</Label>
            <SearchPicker value={project} onChange={setProject} search={searchProjects} placeholder="Not linked to a project" />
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

interface ActionDraft { _id?: string; description: string; owner: PickerOption | null; dueDate: string; done: boolean }

/** Safety team: investigation findings, root cause and the actions with owners and due dates. */
export function InvestigationDialog({ open, incident, onClose, onSaved }: IncidentDialogProps) {
  const projectId = incident.project?._id;
  const [investigator, setInvestigator] = useState<PickerOption | null>(null);
  const [immediateCause, setImmediateCause] = useState("");
  const [rootCause, setRootCause] = useState("");
  const [findings, setFindings] = useState("");
  const [actions, setActions] = useState<ActionDraft[]>([]);
  const [complete, setComplete] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const current = incident.investigation;
    setInvestigator(personOption(current?.investigator));
    setImmediateCause(current?.immediateCause ?? "");
    setRootCause(current?.rootCause ?? "");
    setFindings(current?.findings ?? "");
    setActions((current?.actions || []).map(a => ({
      _id: a._id,
      description: a.description,
      owner: personOption(a.owner),
      dueDate: dayInput(a.dueDate),
      done: a.status === "done",
    })));
    setComplete(!!current?.completedAt);
  }, [open, incident]);

  const setAction = (index: number, patch: Partial<ActionDraft>) =>
    setActions(prev => prev.map((a, i) => (i === index ? { ...a, ...patch } : a)));

  const save = async () => {
    if (complete && !rootCause.trim()) {
      toast.error("Record the root cause to complete the investigation");
      return;
    }
    const incompleteAction = actions.findIndex(a => !a.description.trim() || !a.owner || !a.dueDate);
    if (incompleteAction >= 0) {
      toast.error(`Action ${incompleteAction + 1} needs a description, an owner and a due date`);
      return;
    }
    setSaving(true);
    try {
      const saved = await safetyAPI.saveInvestigation(incident._id, {
        investigator: investigator?.id ?? "",
        immediateCause,
        rootCause,
        findings,
        actions: actions.map(a => ({ ...(a._id ? { _id: a._id } : {}), description: a.description.trim(), owner: a.owner!.id, dueDate: a.dueDate })),
        complete,
      });
      toast.success("Investigation saved");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the investigation"));
    } finally {
      setSaving(false);
    }
  };

  const peopleSearch = projectId ? searchProjectPeople(projectId) : async () => [];

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Investigation</DialogTitle>
          <DialogDescription>
            Saving moves an open or acknowledged incident to investigating. New action owners are notified.
          </DialogDescription>
        </DialogHeader>

        {!projectId && (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-700 dark:text-amber-400">
            This incident has no project, so people cannot be picked. Set its project in the classification first.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Investigator</Label>
            <SearchPicker
              value={investigator}
              onChange={setInvestigator}
              search={peopleSearch}
              reloadKey={projectId}
              disabled={!projectId}
              placeholder="No investigator named"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inv-immediate">Immediate cause</Label>
            <Textarea id="inv-immediate" rows={3} maxLength={2000} value={immediateCause} onChange={e => setImmediateCause(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inv-root">Root cause{complete ? " *" : ""}</Label>
            <Textarea id="inv-root" rows={3} maxLength={2000} value={rootCause} onChange={e => setRootCause(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="inv-findings">Findings</Label>
            <Textarea id="inv-findings" rows={4} maxLength={4000} value={findings} onChange={e => setFindings(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Actions</Label>
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              disabled={!projectId}
              onClick={() => setActions(prev => [...prev, { description: "", owner: null, dueDate: "", done: false }])}
            >
              <Plus className="h-4 w-4" /> Add action
            </Button>
          </div>
          {actions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No actions yet.</p>
          ) : (
            <div className="space-y-2">
              {actions.map((action, i) => (
                <div key={action._id ?? `new-${i}`} className="grid gap-2 rounded-md border p-3 sm:grid-cols-[1fr_200px_150px_auto]">
                  <Input
                    aria-label={`Action ${i + 1} description`}
                    placeholder="What must be done"
                    maxLength={1000}
                    value={action.description}
                    onChange={e => setAction(i, { description: e.target.value })}
                  />
                  <SearchPicker
                    value={action.owner}
                    onChange={owner => setAction(i, { owner })}
                    search={peopleSearch}
                    reloadKey={projectId}
                    disabled={!projectId}
                    clearable={false}
                    placeholder="Owner"
                  />
                  <Input aria-label={`Action ${i + 1} due date`} type="date" value={action.dueDate} onChange={e => setAction(i, { dueDate: e.target.value })} />
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove action ${i + 1}`}
                    disabled={action.done}
                    title={action.done ? "A completed action stays on record" : undefined}
                    onClick={() => setActions(prev => prev.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  {action.done && <p className="text-xs text-emerald-700 dark:text-emerald-400 sm:col-span-4">Done</p>}
                </div>
              ))}
            </div>
          )}
        </div>

        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={complete} onCheckedChange={v => setComplete(v === true)} />
          Investigation complete (needs the root cause)
        </label>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save investigation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
