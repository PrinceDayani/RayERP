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
import {
  supplyAPI, supplyError, type InventoryItem, type MaterialRequest, type MaterialRequestPriority, type ProjectRef
} from "@/lib/api/supplyAPI";
import { isPositive, numberOrEmpty, todayLocal } from "./format";
import { ItemPicker, ProjectPicker } from "./pickers";
import { useReference } from "./useReference";

interface Row { key: number; item: InventoryItem | null; name: string; quantity: number | ""; unit: string }

let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, item: null, name: "", quantity: "", unit: "" });

/** Raise a material request from the web; the same records the Ray Site field app creates. */
export function MaterialRequestDialog({
  open, onClose, onSaved,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (request: MaterialRequest) => void;
}) {
  const reference = useReference();
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [neededBy, setNeededBy] = useState("");
  const [priority, setPriority] = useState<MaterialRequestPriority>("normal");
  const [notes, setNotes] = useState("");
  const [rows, setRows] = useState<Row[]>([blankRow()]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProject(null);
    setNeededBy("");
    setPriority("normal");
    setNotes("");
    setRows([blankRow()]);
  }, [open]);

  const update = (key: number, patch: Partial<Row>) => setRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)));

  const filled = rows.filter(r => r.name.trim());
  const valid = filled.length > 0 && filled.every(r => isPositive(r.quantity));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await supplyAPI.createMaterialRequest({
        project: project?._id,
        neededBy: neededBy || undefined,
        priority,
        notes: notes.trim() || undefined,
        items: filled.map(r => ({ name: r.name.trim(), quantity: Number(r.quantity), unit: r.unit.trim() || undefined })),
      });
      toast.success("Material request raised");
      onSaved(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not raise the request"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Raise material request</DialogTitle>
          <DialogDescription>Pick from the item master to fill the description and unit, or type them.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-3">
            <Label>Project</Label>
            <ProjectPicker value={project} onChange={setProject} placeholder="No project" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mr-needed">Needed by</Label>
            <Input id="mr-needed" type="date" min={todayLocal()} value={neededBy} onChange={e => setNeededBy(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mr-priority">Priority</Label>
            <Select value={priority} onValueChange={v => setPriority(v as MaterialRequestPriority)}>
              <SelectTrigger id="mr-priority"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="normal">Normal</SelectItem>
                <SelectItem value="urgent">Urgent</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="mr-notes">Notes</Label>
            <Textarea id="mr-notes" rows={2} maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Materials</Label>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setRows(prev => [...prev, blankRow()])} disabled={rows.length >= 50}>
              <Plus className="h-4 w-4" /> Add line
            </Button>
          </div>
          <datalist id="supply-mr-units">
            {(reference?.units ?? []).map(unit => <option key={unit} value={unit} />)}
          </datalist>
          {rows.map(row => (
            <div key={row.key} className="grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[200px_1fr_100px_100px_auto]">
              <ItemPicker
                value={row.item}
                placeholder="From item master"
                onChange={item => update(row.key, item ? { item, name: item.name, unit: item.unit } : { item: null })}
              />
              <Input placeholder="Description" maxLength={120} aria-label="Description" value={row.name} onChange={e => update(row.key, { name: e.target.value })} />
              <Input type="number" min={0} step="any" placeholder="Qty" aria-label="Quantity" value={row.quantity} onChange={e => update(row.key, { quantity: numberOrEmpty(e.target.value) })} />
              <Input placeholder="Unit" list="supply-mr-units" maxLength={20} aria-label="Unit" value={row.unit} onChange={e => update(row.key, { unit: e.target.value })} />
              <Button variant="ghost" size="icon" aria-label="Remove line" disabled={rows.length === 1} onClick={() => setRows(prev => prev.filter(r => r.key !== row.key))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Raise request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
