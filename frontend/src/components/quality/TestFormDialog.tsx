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
import { searchQualityProjects } from "./pickers";
import {
  TEST_KIND_LABELS, errorMessage, qualityAPI, todayInput,
  type MaterialTest, type MaterialTestInput, type PickerOption, type TestKind, type TestType
} from "@/lib/api/qualityAPI";

interface TestFormDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: (test: MaterialTest) => void;
}

type Line = { label: string; specMin: string; specMax: string; readings: string };

const NONE = "none";
const DEFAULT_AGES = "7, 28";
const emptyLine = (label = ""): Line => ({ label, specMin: "", specMax: "", readings: "" });
const asText = (n?: number | null) => (n === undefined || n === null ? "" : String(n));

/** "12.5, 13, 12.8" as numbers; null when any entry is not a number. */
export const parseReadings = (text: string): number[] | null => {
  const parts = text.split(/[,\s]+/).map(p => p.trim()).filter(Boolean);
  const values = parts.map(Number);
  return values.some(v => !Number.isFinite(v)) ? null : values;
};

/** Record a material test. Cube tests get one line per age, due cast date + age; others take lines and optional readings. */
export function TestFormDialog({ open, onClose, onSaved }: TestFormDialogProps) {
  const [types, setTypes] = useState<TestType[]>([]);
  const [project, setProject] = useState<PickerOption | null>(null);
  const [typeId, setTypeId] = useState(NONE);
  const [kind, setKind] = useState<TestKind>("concrete_cube");
  const [title, setTitle] = useState("");
  const [sampleId, setSampleId] = useState("");
  const [location, setLocation] = useState("");
  const [unit, setUnit] = useState("");
  const [castDate, setCastDate] = useState("");
  const [sampledOn, setSampledOn] = useState("");
  const [lab, setLab] = useState("");
  const [specMin, setSpecMin] = useState("");
  const [specMax, setSpecMax] = useState("");
  const [ages, setAges] = useState(DEFAULT_AGES);
  const [lines, setLines] = useState<Line[]>([emptyLine("Result")]);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProject(null);
    setTypeId(NONE);
    setKind("concrete_cube");
    setTitle("");
    setSampleId("");
    setLocation("");
    setUnit("");
    setCastDate("");
    setSampledOn(todayInput());
    setLab("");
    setSpecMin("");
    setSpecMax("");
    setAges(DEFAULT_AGES);
    setLines([emptyLine("Result")]);
    setRemarks("");
    qualityAPI.testTypes().then(setTypes).catch(() => setTypes([]));
  }, [open]);

  const chooseType = (id: string) => {
    setTypeId(id);
    const type = types.find(t => t._id === id);
    if (!type) return;
    setKind(type.kind);
    setUnit(type.unit);
    setSpecMin(asText(type.specMin));
    setSpecMax(asText(type.specMax));
    if (type.kind === "concrete_cube") setAges(type.ageDays.length ? type.ageDays.join(", ") : DEFAULT_AGES);
    if (!title) setTitle(type.name);
  };

  const setLine = (index: number, patch: Partial<Line>) => setLines(list => list.map((l, i) => (i === index ? { ...l, ...patch } : l)));

  const save = async () => {
    if (!project) {
      toast.error("Choose the project");
      return;
    }
    const input: MaterialTestInput = {
      project: project.id,
      ...(typeId !== NONE ? { testType: typeId } : { kind }),
      title, sampleId, location, unit, castDate, sampledOn, lab, specMin, specMax, remarks,
    };
    if (kind === "concrete_cube") {
      const parsed = parseReadings(ages);
      if (!parsed || !parsed.length) {
        toast.error("Enter the cube ages in days, e.g. 7, 28");
        return;
      }
      input.rows = parsed.map(ageDays => ({ ageDays }));
    } else {
      const rows = [];
      for (const line of lines) {
        const observed = line.readings.trim() ? parseReadings(line.readings) : [];
        if (observed === null) {
          toast.error(`Readings for "${line.label || "a line"}" must be numbers`);
          return;
        }
        rows.push({ label: line.label, specMin: line.specMin, specMax: line.specMax, ...(observed.length ? { observed } : {}) });
      }
      input.rows = rows;
    }
    setSaving(true);
    try {
      const saved = await qualityAPI.createTest(input);
      toast.success(`Test ${saved.testNumber} recorded`);
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not record the test"));
    } finally {
      setSaving(false);
    }
  };

  const cube = kind === "concrete_cube";

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record material test</DialogTitle>
          <DialogDescription>
            Pass or fail is worked out from the average reading against the specified minimum and maximum.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project *</Label>
            <SearchPicker value={project} onChange={setProject} search={searchQualityProjects} placeholder="Choose a project" />
          </div>
          <div className="space-y-1.5">
            <Label>Test type</Label>
            <Select value={typeId} onValueChange={chooseType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>None (enter the details)</SelectItem>
                {types.map(t => <SelectItem key={t._id} value={t._id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Kind</Label>
            <Select value={kind} onValueChange={v => setKind(v as TestKind)} disabled={typeId !== NONE}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(TEST_KIND_LABELS) as TestKind[]).map(k => <SelectItem key={k} value={k}>{TEST_KIND_LABELS[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-title">Title *</Label>
            <Input id="mt-title" value={title} maxLength={200} placeholder="e.g. M25 slab pour, grid C-D" onChange={e => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-sample">Sample ID *</Label>
            <Input id="mt-sample" value={sampleId} maxLength={60} onChange={e => setSampleId(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-location">Location</Label>
            <Input id="mt-location" value={location} maxLength={200} onChange={e => setLocation(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-lab">Lab</Label>
            <Input id="mt-lab" value={lab} maxLength={120} onChange={e => setLab(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-cast">Date cast{cube ? " *" : ""}</Label>
            <Input id="mt-cast" type="date" value={castDate} onChange={e => setCastDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-sampled">Date sampled</Label>
            <Input id="mt-sampled" type="date" value={sampledOn} onChange={e => setSampledOn(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mt-unit">Unit *</Label>
            <Input id="mt-unit" value={unit} maxLength={30} placeholder={cube ? "N/mm²" : "e.g. mm, %"} onChange={e => setUnit(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="mt-min">Specified min</Label>
              <Input id="mt-min" type="number" step="any" inputMode="decimal" value={specMin} onChange={e => setSpecMin(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-max">Specified max</Label>
              <Input id="mt-max" type="number" step="any" inputMode="decimal" value={specMax} onChange={e => setSpecMax(e.target.value)} />
            </div>
          </div>

          {cube ? (
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="mt-ages">Cube ages (days) *</Label>
              <Input id="mt-ages" value={ages} placeholder="7, 28" onChange={e => setAges(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                Each age is due on the cast date plus that many days. The oldest age carries the specified strength and decides the result.
              </p>
            </div>
          ) : (
            <div className="space-y-2 sm:col-span-2">
              <div className="flex items-center justify-between">
                <Label>Lines</Label>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setLines(list => [...list, emptyLine()])}>
                  <Plus className="h-4 w-4" /> Add line
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                One line per reading set (e.g. per sieve). Blank limits use the specified min / max above. Readings can be entered now or later.
              </p>
              {lines.map((line, i) => (
                <div key={i} className="grid gap-2 rounded-md border p-2 sm:grid-cols-[1.2fr_0.7fr_0.7fr_1.4fr_auto]">
                  <Input aria-label="Line label" placeholder="Label *" value={line.label} maxLength={60} onChange={e => setLine(i, { label: e.target.value })} />
                  <Input aria-label="Line minimum" placeholder="Min" type="number" step="any" value={line.specMin} onChange={e => setLine(i, { specMin: e.target.value })} />
                  <Input aria-label="Line maximum" placeholder="Max" type="number" step="any" value={line.specMax} onChange={e => setLine(i, { specMax: e.target.value })} />
                  <Input aria-label="Readings" placeholder="Readings, e.g. 75, 80" value={line.readings} onChange={e => setLine(i, { readings: e.target.value })} />
                  <Button variant="ghost" size="icon" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(list => list.filter((_, j) => j !== i))}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="mt-remarks">Remarks</Label>
            <Textarea id="mt-remarks" rows={2} maxLength={1000} value={remarks} onChange={e => setRemarks(e.target.value)} />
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
