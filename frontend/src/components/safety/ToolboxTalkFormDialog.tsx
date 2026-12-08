"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, UserPlus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { useAuth } from "@/contexts/AuthContext";
import { dayInput, errorMessage, todayInput, type PickerOption } from "@/lib/api/qualityAPI";
import { employeeName, safetyAPI, type ToolboxTalk } from "@/lib/api/safetyAPI";
import { personOption, projectOption, searchEmployees, searchProjectPeople, searchProjects } from "./pickers";

interface AttendeeDraft { employee?: string; name: string; detail?: string }

interface ToolboxTalkFormDialogProps {
  open: boolean;
  /** The talk to edit; absent to record a new one. */
  talk?: ToolboxTalk | null;
  onClose: () => void;
  onSaved: (talk: ToolboxTalk) => void;
}

export function ToolboxTalkFormDialog({ open, talk, onClose, onSaved }: ToolboxTalkFormDialogProps) {
  const { user } = useAuth();
  const [project, setProject] = useState<PickerOption | null>(null);
  const [date, setDate] = useState("");
  const [topic, setTopic] = useState("");
  const [location, setLocation] = useState("");
  const [conductedBy, setConductedBy] = useState<PickerOption | null>(null);
  const [duration, setDuration] = useState("");
  const [attendees, setAttendees] = useState<AttendeeDraft[]>([]);
  const [attendeeCount, setAttendeeCount] = useState("");
  const [notes, setNotes] = useState("");
  const [picking, setPicking] = useState<PickerOption | null>(null);
  const [typedName, setTypedName] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPicking(null);
    setTypedName("");
    if (talk) {
      setProject(projectOption(talk.project));
      setDate(dayInput(talk.date));
      setTopic(talk.topic);
      setLocation(talk.location ?? "");
      setConductedBy(personOption(talk.conductedBy));
      setDuration(talk.durationMinutes ? String(talk.durationMinutes) : "");
      setAttendees((talk.attendees || []).map(a => (a.employee
        ? { employee: a.employee._id, name: employeeName(a.employee) || a.name, detail: a.employee.employeeId }
        : { name: a.name })));
      setAttendeeCount(String(talk.attendeeCount));
      setNotes(talk.notes ?? "");
    } else {
      setProject(null);
      setDate(todayInput());
      setTopic("");
      setLocation("");
      setConductedBy(user ? { id: user._id, label: user.name } : null);
      setDuration("");
      setAttendees([]);
      setAttendeeCount("");
      setNotes("");
    }
  }, [open, talk, user]);

  const addEmployee = (option: PickerOption | null) => {
    setPicking(null);
    if (!option) return;
    if (attendees.some(a => a.employee === option.id)) {
      toast.error(`${option.label} is already listed`);
      return;
    }
    setAttendees(prev => [...prev, { employee: option.id, name: option.label, detail: option.detail }]);
  };

  const addName = () => {
    const name = typedName.trim();
    if (!name) return;
    setAttendees(prev => [...prev, { name }]);
    setTypedName("");
  };

  const count = attendeeCount === "" ? attendees.length : Number(attendeeCount);

  const save = async () => {
    if (!project) return toast.error("Choose the project");
    if (!topic.trim()) return toast.error("Give the topic");
    if (!date) return toast.error("Give the date");
    if (date > todayInput()) return toast.error("The date cannot be in the future");
    if (!count || count < 1) return toast.error("Give the number of attendees or list them");
    if (count < attendees.length) return toast.error("The attendee count is less than the people listed");
    setSaving(true);
    try {
      const input = {
        date,
        topic: topic.trim(),
        location: location.trim(),
        // Left empty on a new talk, the backend records the caller as the presenter.
        conductedBy: conductedBy?.id,
        durationMinutes: duration || undefined,
        attendeeCount: count,
        attendees: attendees.map(a => (a.employee ? { employee: a.employee } : { name: a.name })),
        notes: notes.trim(),
      };
      const saved = talk
        ? await safetyAPI.updateToolboxTalk(talk._id, input)
        : await safetyAPI.createToolboxTalk({ ...input, project: project.id });
      toast.success(talk ? "Toolbox talk updated" : "Toolbox talk recorded");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the toolbox talk"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{talk ? `Edit ${talk.tbtNumber}` : "Record toolbox talk"}</DialogTitle>
          <DialogDescription>Who attended: pick employees, or type the names of others such as subcontractors&apos; workers.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project *</Label>
            <SearchPicker
              value={project}
              onChange={v => { setProject(v); }}
              search={searchProjects}
              disabled={!!talk}
              placeholder="Choose the project"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tb-date">Date *</Label>
            <Input id="tb-date" type="date" max={todayInput()} value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tb-duration">Duration (minutes)</Label>
            <Input id="tb-duration" type="number" min={1} max={600} step={1} value={duration} onChange={e => setDuration(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="tb-topic">Topic *</Label>
            <Input id="tb-topic" maxLength={200} value={topic} onChange={e => setTopic(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tb-location">Location</Label>
            <Input id="tb-location" maxLength={200} value={location} onChange={e => setLocation(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Conducted by</Label>
            <SearchPicker
              value={conductedBy}
              onChange={setConductedBy}
              search={project ? searchProjectPeople(project.id) : async () => []}
              reloadKey={project?.id}
              disabled={!project}
              placeholder={project ? "Me" : "Choose the project first"}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Attendees</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            <SearchPicker value={picking} onChange={addEmployee} search={searchEmployees} placeholder="Add an employee" clearable={false} />
            <div className="flex gap-2">
              <Input
                placeholder="Or type a name"
                maxLength={120}
                value={typedName}
                onChange={e => setTypedName(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addName(); } }}
              />
              <Button variant="outline" size="icon" aria-label="Add name" onClick={addName} disabled={!typedName.trim()}>
                <UserPlus className="h-4 w-4" />
              </Button>
            </div>
          </div>
          {attendees.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {attendees.map((a, i) => (
                <span key={`${a.employee ?? a.name}-${i}`} className="inline-flex items-center gap-1 rounded-full border bg-muted/50 py-0.5 pl-2.5 pr-1 text-xs">
                  {a.name}{a.detail ? <span className="text-muted-foreground">({a.detail})</span> : null}
                  <button
                    type="button"
                    aria-label={`Remove ${a.name}`}
                    className="rounded-full p-0.5 hover:bg-muted"
                    onClick={() => setAttendees(prev => prev.filter((_, j) => j !== i))}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">Nobody listed. Give the head count below instead.</p>
          )}
          <div className="flex items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="tb-count">Attendee count *</Label>
              <Input
                id="tb-count"
                type="number"
                min={Math.max(1, attendees.length)}
                max={5000}
                step={1}
                className="w-[140px]"
                placeholder={attendees.length ? String(attendees.length) : ""}
                value={attendeeCount}
                onChange={e => setAttendeeCount(e.target.value)}
              />
            </div>
            <p className="pb-2 text-xs text-muted-foreground">Left blank, the count is the number of people listed.</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="tb-notes">Notes</Label>
          <Textarea id="tb-notes" rows={3} maxLength={2000} value={notes} onChange={e => setNotes(e.target.value)} />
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
