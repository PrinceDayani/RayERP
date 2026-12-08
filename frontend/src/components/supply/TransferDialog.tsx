"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supplyAPI, supplyError, type InventoryItem, type InventoryStore, type StockTransfer } from "@/lib/api/supplyAPI";
import { isPositive, numberOrEmpty, todayLocal } from "./format";
import { ItemPicker, StorePicker } from "./pickers";
import { StockHint } from "./StockHint";

interface Line { key: number; item: InventoryItem | null; quantity: number | "" }

let nextKey = 1;
const blankLine = (): Line => ({ key: nextKey++, item: null, quantity: "" });

/** Dispatch stock to another store; it is in transit until the destination receives it. */
export function TransferDialog({ open, onClose, onPosted }: { open: boolean; onClose: () => void; onPosted: (doc: StockTransfer) => void }) {
  const [fromStore, setFromStore] = useState<InventoryStore | null>(null);
  const [toStore, setToStore] = useState<InventoryStore | null>(null);
  const [dispatchDate, setDispatchDate] = useState(todayLocal());
  const [vehicleNo, setVehicleNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFromStore(null);
    setToStore(null);
    setDispatchDate(todayLocal());
    setVehicleNo("");
    setRemarks("");
    setLines([blankLine()]);
  }, [open]);

  const update = (key: number, patch: Partial<Line>) => setLines(prev => prev.map(l => (l.key === key ? { ...l, ...patch } : l)));

  const filled = lines.filter(l => l.item);
  const duplicate = new Set(filled.map(l => l.item!._id)).size !== filled.length;
  const sameStore = !!fromStore && !!toStore && fromStore._id === toStore._id;
  const valid = !!fromStore && !!toStore && !sameStore && filled.length > 0 && filled.every(l => isPositive(l.quantity)) && !duplicate;

  const post = async () => {
    if (!fromStore || !toStore) return;
    setSaving(true);
    try {
      const doc = await supplyAPI.createTransfer({
        fromStore: fromStore._id,
        toStore: toStore._id,
        dispatchDate,
        vehicleNo: vehicleNo.trim() || undefined,
        remarks: remarks.trim() || undefined,
        lines: filled.map(l => ({ item: l.item!._id, quantity: Number(l.quantity) })),
      });
      toast.success(`${doc.transferNumber} dispatched`);
      onPosted(doc);
    } catch (error) {
      toast.error(supplyError(error, "Could not dispatch the transfer"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Transfer between stores</DialogTitle>
          <DialogDescription>Stock leaves the source at average cost now and enters the destination when it is received there. No journal: both stores sit on one Inventory account.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>From store</Label>
            <StorePicker value={fromStore} onChange={setFromStore} />
          </div>
          <div className="space-y-1.5">
            <Label>To store</Label>
            <StorePicker value={toStore} onChange={setToStore} />
            {sameStore && <p className="text-xs text-destructive">Choose a different destination.</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="transfer-date">Dispatch date</Label>
            <Input id="transfer-date" type="date" max={todayLocal()} value={dispatchDate} onChange={e => setDispatchDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="transfer-vehicle">Vehicle no.</Label>
            <Input id="transfer-vehicle" maxLength={30} value={vehicleNo} onChange={e => setVehicleNo(e.target.value.toUpperCase())} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="transfer-remarks">Remarks</Label>
            <Textarea id="transfer-remarks" rows={1} maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Lines</Label>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setLines(prev => [...prev, blankLine()])} disabled={lines.length >= 100}>
              <Plus className="h-4 w-4" /> Add line
            </Button>
          </div>
          {lines.map(line => (
            <div key={line.key} className="grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[1fr_140px_auto]">
              <div className="min-w-0 space-y-1">
                <ItemPicker value={line.item} onChange={item => update(line.key, { item })} />
                <StockHint storeId={fromStore?._id} item={line.item} />
              </div>
              <Input
                type="number" min={0} step="any" aria-label="Quantity" placeholder={`Qty${line.item ? ` (${line.item.unit})` : ""}`}
                value={line.quantity} onChange={e => update(line.key, { quantity: numberOrEmpty(e.target.value) })}
              />
              <Button variant="ghost" size="icon" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(prev => prev.filter(l => l.key !== line.key))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {duplicate && <p className="text-xs text-destructive">Each item may appear only once per transfer.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={post} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Dispatch
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
