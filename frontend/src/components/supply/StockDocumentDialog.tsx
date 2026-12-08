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
  supplyAPI, supplyError, type AdjustmentReason, type InventoryItem, type InventoryStore, type StockAdjustment
} from "@/lib/api/supplyAPI";
import { formatINR, isPositive, numberOrEmpty, REASON_LABELS, round2, todayLocal } from "./format";
import { ItemPicker, StorePicker } from "./pickers";
import { StockHint } from "./StockHint";
import { useReference } from "./useReference";

interface Line {
  key: number;
  item: InventoryItem | null;
  direction: "in" | "out";
  quantity: number | "";
  rate: number | "";
}

let nextKey = 1;
const blankLine = (): Line => ({ key: nextKey++, item: null, direction: "out", quantity: "", rate: "" });

/**
 * Opening stock (items with no movements in the store yet; no journal) or a stock adjustment
 * (gains at the given or average rate, losses at average cost; journal against material consumption).
 */
export function StockDocumentDialog({
  open, kind, store: fixedStore, onClose, onPosted,
}: {
  open: boolean;
  kind: "OPENING" | "ADJUSTMENT";
  store?: InventoryStore | null;
  onClose: () => void;
  onPosted: (doc: StockAdjustment) => void;
}) {
  const reference = useReference();
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [reason, setReason] = useState<AdjustmentReason | "">("");
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [saving, setSaving] = useState(false);
  const opening = kind === "OPENING";

  useEffect(() => {
    if (!open) return;
    setStore(fixedStore ?? null);
    setDate(todayLocal());
    setReason("");
    setRemarks("");
    setLines([blankLine()]);
  }, [open, fixedStore]);

  const update = (key: number, patch: Partial<Line>) => setLines(prev => prev.map(l => (l.key === key ? { ...l, ...patch } : l)));

  const filled = lines.filter(l => l.item);
  const duplicate = new Set(filled.map(l => l.item!._id)).size !== filled.length;
  const linesValid = filled.length > 0 && filled.every(l => isPositive(l.quantity) && (l.rate === "" || l.rate >= 0)) && !duplicate;
  const valid = !!store && linesValid && (opening || (!!reason && !!remarks.trim()));
  const openingValue = round2(filled.reduce((sum, l) => sum + (Number(l.quantity) || 0) * (Number(l.rate) || 0), 0));

  const post = async () => {
    if (!store) return;
    setSaving(true);
    try {
      const doc = opening
        ? await supplyAPI.postOpening({
          store: store._id, date, remarks: remarks.trim() || undefined,
          lines: filled.map(l => ({ item: l.item!._id, quantity: Number(l.quantity), rate: Number(l.rate) || 0 })),
        })
        : await supplyAPI.createAdjustment({
          store: store._id, date, reason: reason as AdjustmentReason, remarks: remarks.trim(),
          lines: filled.map(l => ({
            item: l.item!._id, direction: l.direction, quantity: Number(l.quantity),
            rate: l.direction === "in" && l.rate !== "" ? Number(l.rate) : undefined,
          })),
        });
      toast.success(`${doc.adjustmentNumber} posted`);
      onPosted(doc);
    } catch (error) {
      toast.error(supplyError(error, opening ? "Could not post the opening stock" : "Could not post the adjustment"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{opening ? "Opening stock" : "Stock adjustment"}</DialogTitle>
          <DialogDescription>
            {opening
              ? "For items with no movements in this store yet. Opening stock posts no journal: enter the inventory opening balance in finance."
              : "Gains are valued at the rate you enter, or the store's average cost if left blank. Losses go out at average cost. Posts to Material Consumption against Inventory."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Store</Label>
            <StorePicker value={store} onChange={setStore} disabled={!!fixedStore} clearable={!fixedStore} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adj-date">Date</Label>
            <Input id="adj-date" type="date" max={todayLocal()} value={date} onChange={e => setDate(e.target.value)} />
          </div>
          {!opening && (
            <div className="space-y-1.5">
              <Label htmlFor="adj-reason">Reason</Label>
              <Select value={reason} onValueChange={v => setReason(v as AdjustmentReason)}>
                <SelectTrigger id="adj-reason"><SelectValue placeholder="Choose a reason" /></SelectTrigger>
                <SelectContent>
                  {(reference?.adjustmentReasons ?? (Object.keys(REASON_LABELS) as AdjustmentReason[])).map(r => (
                    <SelectItem key={r} value={r}>{REASON_LABELS[r]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className={opening ? "space-y-1.5 sm:col-span-3" : "space-y-1.5 sm:col-span-2"}>
            <Label htmlFor="adj-remarks">Remarks{opening ? " (optional)" : ""}</Label>
            <Textarea id="adj-remarks" rows={1} maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} />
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
            <div key={line.key} className="grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[1fr_110px_120px_130px_auto]">
              <div className="min-w-0 space-y-1">
                <ItemPicker value={line.item} onChange={item => update(line.key, { item })} />
                {!opening && <StockHint storeId={store?._id} item={line.item} />}
              </div>
              {opening ? (
                <div className="flex h-10 items-center text-xs text-muted-foreground">Into store</div>
              ) : (
                <Select value={line.direction} onValueChange={v => update(line.key, { direction: v as "in" | "out" })}>
                  <SelectTrigger aria-label="Direction"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="out">Reduce</SelectItem>
                    <SelectItem value="in">Increase</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Input
                type="number" min={0} step="any" placeholder={`Qty${line.item ? ` (${line.item.unit})` : ""}`} aria-label="Quantity"
                value={line.quantity} onChange={e => update(line.key, { quantity: numberOrEmpty(e.target.value) })}
              />
              <Input
                type="number" min={0} step="any" aria-label="Rate"
                placeholder={opening ? "Rate" : line.direction === "in" ? "Rate (avg if blank)" : "At average cost"}
                disabled={!opening && line.direction === "out"}
                value={!opening && line.direction === "out" ? "" : line.rate}
                onChange={e => update(line.key, { rate: numberOrEmpty(e.target.value) })}
              />
              <Button variant="ghost" size="icon" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(prev => prev.filter(l => l.key !== line.key))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {duplicate && <p className="text-xs text-destructive">Each item may appear only once.</p>}
          {opening && <p className="text-right text-sm text-muted-foreground">Opening value {formatINR(openingValue)}</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={post} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Post
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
