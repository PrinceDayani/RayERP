"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { contractsAPI, contractsError, type LookupWorkOrder, type SubBill, type SubBillPreview } from "@/lib/api/contractsAPI";
import { formatINR, monthStartLocal, todayLocal } from "./format";

const BILLABLE = ["approved", "issued", "in-progress", "completed"];

/** Picks a work order and period, previews the subcontractor bill, and creates the draft. */
export function SubBillCreateDialog({
  open, workOrders, initialWorkOrder, onClose, onCreated,
}: {
  open: boolean;
  workOrders: LookupWorkOrder[];
  initialWorkOrder?: string;
  onClose: () => void;
  onCreated: (bill: SubBill) => void;
}) {
  const billable = workOrders.filter(w => BILLABLE.includes(w.status));
  const [workOrder, setWorkOrder] = useState("");
  const [periodFrom, setPeriodFrom] = useState(monthStartLocal());
  const [periodTo, setPeriodTo] = useState(todayLocal());
  const [billDate, setBillDate] = useState(todayLocal());
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [preview, setPreview] = useState<SubBillPreview | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setWorkOrder(initialWorkOrder && workOrders.some(w => w._id === initialWorkOrder && BILLABLE.includes(w.status)) ? initialWorkOrder : "");
    setPeriodFrom(monthStartLocal());
    setPeriodTo(todayLocal());
    setBillDate(todayLocal());
    setInvoiceNumber("");
    setInvoiceDate("");
    setPreview(null);
  }, [open, initialWorkOrder, workOrders]);

  const input = {
    workOrder, periodFrom, periodTo, billDate,
    subcontractorInvoiceNumber: invoiceNumber.trim() || undefined,
    subcontractorInvoiceDate: invoiceDate || undefined,
  };

  const call = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      toast.error(contractsError(error, failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>New subcontractor bill</DialogTitle>
          <DialogDescription>
            The bill takes verified, unbilled subcontract measurements of the work order dated in the period, at work-order rates.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label>Work order</Label>
            <Select value={workOrder} onValueChange={value => { setWorkOrder(value); setPreview(null); }}>
              <SelectTrigger><SelectValue placeholder={billable.length ? "Select work order" : "No approved work order"} /></SelectTrigger>
              <SelectContent>
                {billable.map(w => <SelectItem key={w._id} value={w._id}>{w.woNumber} — {w.subcontractorName} ({w.title})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sb-from">Period from</Label>
            <Input id="sb-from" type="date" max={periodTo || todayLocal()} value={periodFrom} onChange={e => { setPeriodFrom(e.target.value); setPreview(null); }} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sb-to">Period to</Label>
            <Input id="sb-to" type="date" min={periodFrom} max={todayLocal()} value={periodTo} onChange={e => { setPeriodTo(e.target.value); setPreview(null); }} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sb-date">Bill date</Label>
            <Input id="sb-date" type="date" max={todayLocal()} value={billDate} onChange={e => setBillDate(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sb-inv">Their invoice no.</Label>
            <Input id="sb-inv" maxLength={60} value={invoiceNumber} onChange={e => setInvoiceNumber(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sb-inv-date">Their invoice date</Label>
            <Input id="sb-inv-date" type="date" max={todayLocal()} value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} />
          </div>
        </div>

        {preview && (
          <div className="space-y-2 rounded-md border bg-muted/30 p-3 text-sm">
            <div className="grid grid-cols-2 gap-2">
              <span className="text-muted-foreground">Measurements this bill</span><span className="text-right">{preview.measurementCount}</span>
              <span className="text-muted-foreground">Gross this bill</span><span className="text-right font-medium">{formatINR(preview.totals.gross)}</span>
              <span className="text-muted-foreground">Deductions</span><span className="text-right">{formatINR(preview.totals.totalDeductions)}</span>
              <span className="text-muted-foreground">Net payable</span><span className="text-right font-semibold">{formatINR(preview.totals.netPayable)}</span>
            </div>
            {preview.warnings.map(warning => (
              <p key={warning} className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{warning}</p>
            ))}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="outline" disabled={busy || !workOrder}
            onClick={() => call(async () => setPreview(await contractsAPI.previewSubBill(input)), "Could not preview the bill")}>
            Preview
          </Button>
          <Button disabled={busy || !workOrder} className="gap-2"
            onClick={() => call(async () => {
              const bill = await contractsAPI.createSubBill(input);
              toast.success("Subcontractor bill drafted");
              onCreated(bill);
            }, "Could not create the bill")}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Create draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
