"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supplyAPI, supplyError, type BoqItemOption, type InventoryItem, type MaterialNorm } from "@/lib/api/supplyAPI";
import { formatQty, isPositive, numberOrEmpty } from "./format";
import { ItemPicker } from "./pickers";

interface Row { key: number; item: InventoryItem | null; qtyPerUnit: number | "" }

let nextKey = 1;
const blankRow = (): Row => ({ key: nextKey++, item: null, qtyPerUnit: "" });

/** Materials one unit of a BOQ item consumes, e.g. 1 m³ of M25 concrete takes 8.0 bags of cement. */
export function NormDialog({
  open, project, boqItem, norm, onClose, onSaved,
}: {
  open: boolean;
  project: string;
  boqItem: BoqItemOption | null;
  norm: MaterialNorm | null;
  onClose: () => void;
  onSaved: (norm: MaterialNorm) => void;
}) {
  const [rows, setRows] = useState<Row[]>([blankRow()]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setRows(norm?.components.length
      ? norm.components.map(c => ({ key: nextKey++, item: { ...c.item, gstRate: c.item.gstRate ?? 0 } as InventoryItem, qtyPerUnit: c.qtyPerUnit }))
      : [blankRow()]);
  }, [open, norm]);

  const update = (key: number, patch: Partial<Row>) => setRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)));

  const filled = rows.filter(r => r.item);
  const duplicate = new Set(filled.map(r => r.item!._id)).size !== filled.length;
  const valid = !!boqItem && filled.length > 0 && filled.every(r => isPositive(r.qtyPerUnit)) && !duplicate;

  const save = async () => {
    if (!boqItem) return;
    setSaving(true);
    try {
      const saved = await supplyAPI.saveNorm({
        project,
        boqItem: boqItem.boqItemId,
        components: filled.map(r => ({ item: r.item!._id, qtyPerUnit: Number(r.qtyPerUnit) })),
      });
      toast.success("Norm saved");
      onSaved(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not save the norm"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Material norm</DialogTitle>
          <DialogDescription>
            {boqItem
              ? `${boqItem.itemCode} · ${boqItem.description} — quantity of each material per 1 ${boqItem.unit}. Executed ${formatQty(boqItem.executedQty)} of ${formatQty(boqItem.plannedQty)} ${boqItem.unit}.`
              : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Materials</Label>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setRows(prev => [...prev, blankRow()])} disabled={rows.length >= 30}>
              <Plus className="h-4 w-4" /> Add material
            </Button>
          </div>
          {rows.map(row => (
            <div key={row.key} className="grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[1fr_170px_auto]">
              <ItemPicker value={row.item} onChange={item => update(row.key, { item })} />
              <Input
                type="number" min={0} step="any" aria-label="Quantity per unit"
                placeholder={`${row.item?.unit ?? "qty"} per ${boqItem?.unit ?? "unit"}`}
                value={row.qtyPerUnit} onChange={e => update(row.key, { qtyPerUnit: numberOrEmpty(e.target.value) })}
              />
              <Button variant="ghost" size="icon" aria-label="Remove material" disabled={rows.length === 1} onClick={() => setRows(prev => prev.filter(r => r.key !== row.key))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {duplicate && <p className="text-xs text-destructive">Each material may appear only once.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save norm
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
