"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Calculator, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plantAPI, plantError, type HireBill, type HireBillComputation, type HireBillInput } from "@/lib/api/plantAPI";
import { RATE_LABELS, UNIT_LABELS, formatDay, formatINR, formatNumber, monthStartLocal, todayLocal } from "./format";
import { useLookup } from "./useLookup";

const blank = (): HireBillInput => ({
  vendor: "",
  equipment: "",
  periodFrom: monthStartLocal(),
  periodTo: todayLocal(),
  billDate: todayLocal(),
  vendorInvoiceNumber: "",
  vendorInvoiceDate: "",
  notes: "",
});

const projectName = (project: { name?: string } | string) => (typeof project === "string" ? "Project" : project.name || "Project");

/** Shows how a bill is worked out: lines per project, the minimum billing top-up and GST. */
export function HireBillBreakdown({ bill }: { bill: Pick<HireBillComputation, "rateBasis" | "rate" | "lines" | "taxableAmount" | "gstRate" | "supplyType" | "cgst" | "sgst" | "igst" | "totalAmount"> }) {
  const unit = UNIT_LABELS[bill.rateBasis];
  const digits = bill.rateBasis === "month" ? 4 : 2;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Project</TableHead>
            <TableHead className="text-right">Logs</TableHead>
            <TableHead className="text-right">Working h</TableHead>
            <TableHead className="text-right">Days worked</TableHead>
            <TableHead className="text-right">Days on hire</TableHead>
            <TableHead className="text-right">Actual ({unit})</TableHead>
            <TableHead className="text-right">Minimum top-up</TableHead>
            <TableHead className="text-right">Billed ({unit})</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {bill.lines.map((line, i) => (
            <TableRow key={i}>
              <TableCell className="font-medium">{projectName(line.project)}</TableCell>
              <TableCell className="text-right tabular-nums">{line.logCount}</TableCell>
              <TableCell className="text-right tabular-nums">{formatNumber(line.workingHours)}</TableCell>
              <TableCell className="text-right tabular-nums">{line.billableDays}</TableCell>
              <TableCell className="text-right tabular-nums">{line.onHireDays}</TableCell>
              <TableCell className="text-right tabular-nums">{formatNumber(line.actualQuantity, digits)}</TableCell>
              <TableCell className="text-right tabular-nums">{line.minimumAdjustment ? formatNumber(line.minimumAdjustment, digits) : "—"}</TableCell>
              <TableCell className="text-right tabular-nums">{formatNumber(line.quantity, digits)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(line.amount)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell colSpan={8} className="text-right">Taxable value at {formatINR(bill.rate)} {RATE_LABELS[bill.rateBasis]}</TableCell>
            <TableCell className="text-right tabular-nums">{formatINR(bill.taxableAmount)}</TableCell>
          </TableRow>
          {bill.supplyType === "intra-state" && (
            <>
              <TableRow>
                <TableCell colSpan={8} className="text-right">CGST {bill.gstRate / 2}%</TableCell>
                <TableCell className="text-right tabular-nums">{formatINR(bill.cgst)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={8} className="text-right">SGST {bill.gstRate / 2}%</TableCell>
                <TableCell className="text-right tabular-nums">{formatINR(bill.sgst)}</TableCell>
              </TableRow>
            </>
          )}
          {bill.supplyType === "inter-state" && (
            <TableRow>
              <TableCell colSpan={8} className="text-right">IGST {bill.gstRate}%</TableCell>
              <TableCell className="text-right tabular-nums">{formatINR(bill.igst)}</TableCell>
            </TableRow>
          )}
          <TableRow>
            <TableCell colSpan={8} className="text-right font-semibold">Total payable</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{formatINR(bill.totalAmount)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

/**
 * Drafts a hire bill for one hired machine over a period. The preview is worked out on the
 * server from approved, unbilled logs; saving reserves those logs so no other bill includes them.
 */
export function HireBillDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (bill: HireBill) => void }) {
  const [form, setForm] = useState<HireBillInput>(blank());
  const [gstRate, setGstRate] = useState("");
  const [preview, setPreview] = useState<HireBillComputation | null>(null);
  const [working, setWorking] = useState(false);
  const [saving, setSaving] = useState(false);

  const vendors = useLookup(() => plantAPI.vendors(), open);
  const machines = useLookup(
    () => (form.vendor ? plantAPI.equipmentOptions({ vendor: form.vendor, ownership: "hired" }) : Promise.resolve([])),
    open && !!form.vendor,
    form.vendor
  );
  const machine = (machines || []).find(m => m._id === form.equipment);

  useEffect(() => {
    if (!open) return;
    setForm(blank());
    setGstRate("");
    setPreview(null);
  }, [open]);

  const set = <K extends keyof HireBillInput>(key: K, value: HireBillInput[K]) => {
    setForm(prev => ({ ...prev, [key]: value }));
    setPreview(null);
  };

  const input = (): HireBillInput => ({
    ...form,
    gstRate: gstRate === "" ? undefined : Number(gstRate),
    vendorInvoiceDate: form.vendorInvoiceDate || undefined,
  });

  const workOut = async () => {
    setWorking(true);
    try {
      setPreview(await plantAPI.previewHireBill(input()));
    } catch (error) {
      setPreview(null);
      toast.error(plantError(error, "Could not work out the bill"));
    } finally {
      setWorking(false);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const bill = await plantAPI.createHireBill(input());
      toast.success(`Draft ${bill.billNumber} saved`);
      onCreated(bill);
    } catch (error) {
      toast.error(plantError(error, "Could not save the bill"));
    } finally {
      setSaving(false);
    }
  };

  const ready = !!form.vendor && !!form.equipment && !!form.periodFrom && !!form.periodTo;

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New hire bill</DialogTitle>
          <DialogDescription>
            Billed from approved daily logs not yet on a bill. Fuel is not on hire bills: it posts to the project when each log is approved.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Vendor</Label>
            <Select value={form.vendor} onValueChange={v => { set("vendor", v); set("equipment", ""); }}>
              <SelectTrigger><SelectValue placeholder={vendors === null ? "Loading…" : vendors.length ? "Choose a vendor" : "No vendor contacts"} /></SelectTrigger>
              <SelectContent>
                {(vendors || []).map(v => <SelectItem key={v._id} value={v._id}>{v.name}{v.company ? ` · ${v.company}` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Machine</Label>
            <Select value={form.equipment} onValueChange={v => set("equipment", v)} disabled={!form.vendor}>
              <SelectTrigger>
                <SelectValue placeholder={!form.vendor ? "Choose a vendor first" : machines === null ? "Loading…" : machines.length ? "Choose a machine" : "No machines hired from this vendor"} />
              </SelectTrigger>
              <SelectContent>
                {(machines || []).map(m => <SelectItem key={m._id} value={m._id}>{m.code} · {m.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {machine?.hire?.rateBasis && (
              <p className="text-xs text-muted-foreground">{formatINR(machine.hire.rate)} {RATE_LABELS[machine.hire.rateBasis]}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hb-gst">GST rate (%)</Label>
            <Input id="hb-gst" type="number" min={0} max={28} placeholder={machine?.hire?.gstRate !== undefined ? `${machine.hire.gstRate} (from hire terms)` : "From hire terms"}
              value={gstRate} onChange={e => { setGstRate(e.target.value); setPreview(null); }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hb-from">Period from</Label>
            <Input id="hb-from" type="date" max={todayLocal()} value={form.periodFrom} onChange={e => set("periodFrom", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hb-to">Period to</Label>
            <Input id="hb-to" type="date" min={form.periodFrom} max={todayLocal()} value={form.periodTo} onChange={e => set("periodTo", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hb-date">Bill date</Label>
            <Input id="hb-date" type="date" value={form.billDate || ""} onChange={e => set("billDate", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hb-inv">Vendor invoice number</Label>
            <Input id="hb-inv" value={form.vendorInvoiceNumber || ""} onChange={e => set("vendorInvoiceNumber", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hb-invdate">Vendor invoice date</Label>
            <Input id="hb-invdate" type="date" value={form.vendorInvoiceDate || ""} onChange={e => set("vendorInvoiceDate", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
            <Label htmlFor="hb-notes">Notes</Label>
            <Textarea id="hb-notes" rows={2} value={form.notes || ""} onChange={e => set("notes", e.target.value)} />
          </div>
        </div>

        {preview && (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
              <span>{preview.logCount} approved log(s) from {formatDay(form.periodFrom)} to {formatDay(form.periodTo)}</span>
              {preview.minimumBilling > 0 && (
                <span>
                  Minimum {formatNumber(preview.minimumBilling)} {UNIT_LABELS[preview.rateBasis]} a month
                  ({formatNumber(preview.totals.minimumQuantity)} for this period; actual {formatNumber(preview.totals.actualQuantity)})
                </span>
              )}
              <span>
                {preview.supplyType === "exempt"
                  ? "No GST"
                  : `${preview.supplyType === "intra-state" ? "Intra-state" : "Inter-state"} supply${preview.companyState && preview.vendorState ? ` (${preview.vendorState} to ${preview.companyState})` : ""}`}
              </span>
            </div>
            {preview.totals.pendingLogs > 0 && (
              <p className="flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 p-2 text-sm text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {preview.totals.pendingLogs} log(s) in this period are still awaiting approval and are left out of this bill.
              </p>
            )}
            <HireBillBreakdown bill={preview} />
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="outline" onClick={workOut} disabled={!ready || working} className="gap-2">
            {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}
            Work out
          </Button>
          <Button onClick={save} disabled={!preview || saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save draft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
