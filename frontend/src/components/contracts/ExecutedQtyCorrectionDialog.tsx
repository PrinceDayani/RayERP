"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { boqApi } from "@/lib/api/boq";
import type { IBOQ } from "@/types/boq";
import { contractsError } from "@/lib/api/contractsAPI";
import { formatQty } from "./format";

/**
 * Administrator override of a BOQ item's executed quantity, which otherwise follows verified
 * measurements. The reason is kept in the BOQ audit trail.
 */
export function ExecutedQtyCorrectionDialog({ open, boq, onClose, onSaved }: { open: boolean; boq: IBOQ; onClose: () => void; onSaved: () => void }) {
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setItemId("");
    setQuantity("");
    setReason("");
  }, [open]);

  const item = boq.items.find(i => i._id === itemId);

  const save = async () => {
    setBusy(true);
    try {
      await boqApi.correctExecutedQuantity(boq._id, itemId, { actualQuantity: Number(quantity), reason: reason.trim() });
      toast.success("Executed quantity corrected");
      onSaved();
    } catch (error) {
      toast.error(contractsError(error, "Could not correct the quantity"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Correct executed quantity</DialogTitle>
          <DialogDescription>
            Executed quantities follow verified measurements. Override one only to fix an error; later verified measurements add to the corrected figure.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>BOQ item</Label>
            <Select value={itemId} onValueChange={value => { setItemId(value); setQuantity(String(boq.items.find(i => i._id === value)?.actualQuantity ?? "")); }}>
              <SelectTrigger><SelectValue placeholder="Select item" /></SelectTrigger>
              <SelectContent>
                {boq.items.map(i => <SelectItem key={i._id} value={i._id!}>{i.itemCode} — {i.description}</SelectItem>)}
              </SelectContent>
            </Select>
            {item && <p className="text-xs text-muted-foreground">Now {formatQty(item.actualQuantity)} of {formatQty(item.plannedQuantity)} {item.unit}</p>}
          </div>
          <div className="space-y-1">
            <Label htmlFor="correct-qty">Executed quantity</Label>
            <Input id="correct-qty" type="number" min="0" step="any" value={quantity} onChange={e => setQuantity(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="correct-reason">Reason</Label>
            <Textarea id="correct-reason" rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy || !itemId || quantity === "" || Number(quantity) < 0 || !reason.trim()} className="gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Correct
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
