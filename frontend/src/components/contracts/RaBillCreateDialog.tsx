"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { contractsAPI, contractsError, type LookupBoq, type RABill, type RABillPreview } from "@/lib/api/contractsAPI";
import { formatINR, monthStartLocal, todayLocal } from "./format";

/** Picks a BOQ and bill period, previews what it would bill, and creates the draft. */
export function RaBillCreateDialog({
  open, projectId, boqs, onClose, onCreated,
}: {
  open: boolean;
  projectId: string;
  boqs: LookupBoq[];
  onClose: () => void;
  onCreated: (bill: RABill) => void;
}) {
  const [boq, setBoq] = useState("");
  const [periodFrom, setPeriodFrom] = useState(monthStartLocal());
  const [periodTo, setPeriodTo] = useState(todayLocal());
  const [billDate, setBillDate] = useState(todayLocal());
  const [preview, setPreview] = useState<RABillPreview | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBoq(boqs.find(b => b.status === "active")?._id ?? boqs[0]?._id ?? "");
    setPeriodFrom(monthStartLocal());
    setPeriodTo(todayLocal());
    setBillDate(todayLocal());
    setPreview(null);
  }, [open, boqs]);

  const input = { project: projectId, boq: boq || undefined, periodFrom, periodTo, billDate };

  const runPreview = async () => {
    setBusy(true);
    try {
      setPreview(await contractsAPI.previewRaBill(input));
    } catch (error) {
      toast.error(contractsError(error, "Could not preview the bill"));
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const bill = await contractsAPI.createRaBill(input);
      toast.success(`${bill.raNumber} drafted`);
      onCreated(bill);
    } catch (error) {
      toast.error(contractsError(error, "Could not create the bill"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>New client RA bill</DialogTitle>
          <DialogDescription>
            The bill takes verified, unbilled client measurements dated in the period, priced at BOQ rates. Deductions start from the contract terms.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label>BOQ</Label>
            <Select value={boq} onValueChange={value => { setBoq(value); setPreview(null); }}>
              <SelectTrigger><SelectValue placeholder={boqs.length ? "Select BOQ" : "No approved BOQ"} /></SelectTrigger>
              <SelectContent>
                {boqs.map(b => <SelectItem key={b._id} value={b._id}>Version {b.version} ({b.status})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ra-from">Period from</Label>
            <Input id="ra-from" type="date" max={periodTo || todayLocal()} value={periodFrom} onChange={e => { setPeriodFrom(e.target.value); setPreview(null); }} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ra-to">Period to</Label>
            <Input id="ra-to" type="date" min={periodFrom} max={todayLocal()} value={periodTo} onChange={e => { setPeriodTo(e.target.value); setPreview(null); }} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ra-date">Bill date</Label>
            <Input id="ra-date" type="date" max={todayLocal()} value={billDate} onChange={e => setBillDate(e.target.value)} />
          </div>
        </div>

        {preview && (
          <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <span className="text-muted-foreground">Measurements this bill</span><span className="text-right">{preview.measurementCount}</span>
              <span className="text-muted-foreground">Items</span><span className="text-right">{preview.lines.filter(l => l.thisQty > 0).length}</span>
              <span className="text-muted-foreground">Gross this bill</span><span className="text-right font-medium">{formatINR(preview.claimed.gross)}</span>
              <span className="text-muted-foreground">GST</span><span className="text-right">{formatINR(preview.claimed.gstTotal)}</span>
              <span className="text-muted-foreground">Deductions</span><span className="text-right">{formatINR(preview.claimed.totalDeductions)}</span>
              <span className="text-muted-foreground">Net receivable</span><span className="text-right font-semibold">{formatINR(preview.claimed.netReceivable)}</span>
            </div>
            {preview.warnings.map(warning => (
              <p key={warning} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{warning}</p>
            ))}
            {preview.measurementCount === 0 && <p className="text-xs text-muted-foreground">No verified, unbilled measurements in this period; the draft can be created and refreshed later.</p>}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="outline" onClick={runPreview} disabled={busy || !periodFrom || !periodTo}>Preview</Button>
          <Button onClick={create} disabled={busy || !periodFrom || !periodTo} className="gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
