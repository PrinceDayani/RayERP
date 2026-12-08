"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supplyAPI, supplyError, type GoodsReceipt, type PurchaseOrderDetail } from "@/lib/api/supplyAPI";
import { formatINR, formatQty, formatRate, lineTax, numberOrEmpty, round2, todayLocal } from "./format";

interface LineEntry { received: number | ""; accepted: number | ""; reason: string }

const EPSILON = 0.0005;
const outstandingOf = (line: { quantity: number; receivedQty: number }) => Math.max(0, Math.round((line.quantity - line.receivedQty) * 1000) / 1000);

/**
 * Receive goods against an approved PO. Accepted quantities enter the delivery store at the PO
 * rate and the journal books Inventory and input GST against the vendor payable.
 */
export function GrnDialog({
  open, poId, onClose, onPosted,
}: {
  open: boolean;
  poId: string | null;
  onClose: () => void;
  onPosted: (grn: GoodsReceipt) => void;
}) {
  const [po, setPo] = useState<PurchaseOrderDetail | null>(null);
  const [entries, setEntries] = useState<Record<string, LineEntry>>({});
  const [receiptDate, setReceiptDate] = useState(todayLocal());
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceDate, setInvoiceDate] = useState("");
  const [challanNo, setChallanNo] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !poId) return;
    let live = true;
    setPo(null);
    setEntries({});
    setReceiptDate(todayLocal());
    setInvoiceNo("");
    setInvoiceDate("");
    setChallanNo("");
    setVehicleNo("");
    setRemarks("");
    supplyAPI.getPurchaseOrder(poId)
      .then(result => live && setPo(result))
      .catch(error => {
        if (!live) return;
        toast.error(supplyError(error, "Could not load the purchase order"));
        onClose();
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, poId]);

  const pending = (po?.lines ?? []).filter(line => outstandingOf(line) > EPSILON);
  const entry = (id: string): LineEntry => entries[id] ?? { received: "", accepted: "", reason: "" };
  const setEntry = (id: string, patch: Partial<LineEntry>) => setEntries(prev => ({ ...prev, [id]: { ...entry(id), ...patch } }));
  const acceptedOf = (e: LineEntry) => (e.accepted === "" ? Number(e.received) || 0 : Number(e.accepted));

  const fillOutstanding = () => setEntries(Object.fromEntries(pending.map(line => [line._id, { received: outstandingOf(line), accepted: "", reason: "" }])));

  const problems: string[] = [];
  const used = pending.filter(line => {
    const e = entry(line._id);
    return e.received !== "" && Number(e.received) > 0;
  });
  for (const line of used) {
    const e = entry(line._id);
    const received = Number(e.received);
    const accepted = acceptedOf(e);
    if (received > outstandingOf(line) + EPSILON) problems.push(`${line.item.code}: more than the ${formatQty(outstandingOf(line))} outstanding`);
    if (accepted < 0 || accepted > received + EPSILON) problems.push(`${line.item.code}: accepted must be between 0 and the received quantity`);
    if (received - accepted > EPSILON && !e.reason.trim()) problems.push(`${line.item.code}: give a reason for the rejected quantity`);
  }

  const totals = used.reduce((acc, line) => {
    const t = lineTax(acceptedOf(entry(line._id)), line.rate, line.gstRate, po?.taxType ?? "INTRA");
    return { taxable: acc.taxable + t.taxableValue, tax: acc.tax + t.cgst + t.sgst + t.igst, total: acc.total + t.total };
  }, { taxable: 0, tax: 0, total: 0 });

  const valid = !!po && used.length > 0 && problems.length === 0;

  const post = async () => {
    if (!po) return;
    setSaving(true);
    try {
      const grn = await supplyAPI.createGoodsReceipt({
        purchaseOrder: po._id,
        receiptDate,
        vendorInvoiceNo: invoiceNo.trim() || undefined,
        vendorInvoiceDate: invoiceDate || undefined,
        challanNo: challanNo.trim() || undefined,
        vehicleNo: vehicleNo.trim() || undefined,
        remarks: remarks.trim() || undefined,
        lines: used.map(line => {
          const e = entry(line._id);
          return { poLine: line._id, receivedQty: Number(e.received), acceptedQty: acceptedOf(e), rejectionReason: e.reason.trim() || undefined };
        }),
      });
      toast.success(`${grn.grnNumber} posted`);
      onPosted(grn);
    } catch (error) {
      toast.error(supplyError(error, "Could not post the goods receipt"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Goods receipt{po ? ` against ${po.poNumber}` : ""}</DialogTitle>
          <DialogDescription>
            {po
              ? `${po.vendorName} → ${po.deliveryStore?.name}. Accepted quantities enter the store at the PO rate. Rejected goods stay outstanding on the PO.`
              : "Loading the purchase order…"}
          </DialogDescription>
        </DialogHeader>
        {!po ? (
          <Skeleton className="h-48 w-full" />
        ) : pending.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing is outstanding on this purchase order.</p>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="grn-date">Receipt date</Label>
                <Input id="grn-date" type="date" max={todayLocal()} value={receiptDate} onChange={e => setReceiptDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grn-invoice">Vendor invoice no.</Label>
                <Input id="grn-invoice" maxLength={50} value={invoiceNo} onChange={e => setInvoiceNo(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grn-invoice-date">Invoice date</Label>
                <Input id="grn-invoice-date" type="date" value={invoiceDate} onChange={e => setInvoiceDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grn-challan">Delivery challan no.</Label>
                <Input id="grn-challan" maxLength={50} value={challanNo} onChange={e => setChallanNo(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grn-vehicle">Vehicle no.</Label>
                <Input id="grn-vehicle" maxLength={30} value={vehicleNo} onChange={e => setVehicleNo(e.target.value.toUpperCase())} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grn-remarks">Remarks</Label>
                <Textarea id="grn-remarks" rows={1} maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} />
              </div>
            </div>

            <div className="flex justify-end">
              <Button variant="outline" size="sm" onClick={fillOutstanding}>Receive everything outstanding</Button>
            </div>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Ordered</TableHead>
                    <TableHead className="text-right">Outstanding</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                    <TableHead className="w-[110px]">Received</TableHead>
                    <TableHead className="w-[110px]">Accepted</TableHead>
                    <TableHead className="min-w-[180px]">Rejection reason</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pending.map(line => {
                    const e = entry(line._id);
                    const rejected = e.received === "" ? 0 : round2(Number(e.received) - acceptedOf(e));
                    return (
                      <TableRow key={line._id}>
                        <TableCell>
                          <div className="font-medium">{line.item.code}</div>
                          <div className="text-xs text-muted-foreground">{line.description}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(line.quantity)} {line.unit}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(outstandingOf(line))}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatRate(line.rate)}</TableCell>
                        <TableCell>
                          <Input
                            type="number" min={0} step="any" aria-label={`Received ${line.item.code}`}
                            value={e.received} onChange={ev => setEntry(line._id, { received: numberOrEmpty(ev.target.value) })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number" min={0} step="any" aria-label={`Accepted ${line.item.code}`}
                            placeholder={e.received === "" ? "" : String(e.received)}
                            value={e.accepted} onChange={ev => setEntry(line._id, { accepted: numberOrEmpty(ev.target.value) })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            maxLength={200} aria-label={`Rejection reason ${line.item.code}`}
                            placeholder={rejected > 0 ? `${formatQty(rejected)} rejected: why?` : ""}
                            disabled={!(rejected > 0)}
                            value={e.reason} onChange={ev => setEntry(line._id, { reason: ev.target.value })}
                          />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            {problems.length > 0 && (
              <ul className="space-y-0.5 text-xs text-destructive">
                {problems.map(problem => <li key={problem}>{problem}</li>)}
              </ul>
            )}
            <div className="flex flex-wrap justify-end gap-4 text-sm">
              <span>Taxable <span className="font-medium tabular-nums">{formatINR(totals.taxable)}</span></span>
              <span>GST <span className="font-medium tabular-nums">{formatINR(totals.tax)}</span></span>
              <span>Payable <span className="font-semibold tabular-nums">{formatINR(totals.total)}</span></span>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={post} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Post receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
