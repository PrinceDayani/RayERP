"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supplyAPI, supplyError, type Rfq } from "@/lib/api/supplyAPI";
import { formatINR, formatQty, numberOrEmpty, round2, toDateInput, vendorLabel } from "./format";
import { useReference } from "./useReference";

interface LineQuote { rate: number | ""; gstRate: string }

/** Record or replace one vendor's quote; lines left without a rate are treated as not quoted. */
export function QuoteDialog({
  open, rfq, vendorId, onClose, onSaved,
}: {
  open: boolean;
  rfq: Rfq;
  vendorId?: string;
  onClose: () => void;
  onSaved: (rfq: Rfq) => void;
}) {
  const reference = useReference();
  const [vendor, setVendor] = useState("");
  const [lines, setLines] = useState<Record<string, LineQuote>>({});
  const [deliveryDays, setDeliveryDays] = useState<number | "">("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [validUntil, setValidUntil] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  const fill = (id: string) => {
    const existing = rfq.quotes.find(q => q.vendor._id === id);
    setVendor(id);
    setLines(Object.fromEntries(rfq.lines.map(line => {
      const quoted = existing?.lines.find(l => l.line === line._id);
      return [line._id, { rate: quoted?.rate ?? "", gstRate: String(quoted?.gstRate ?? line.item.gstRate ?? 18) }];
    })));
    setDeliveryDays(existing?.deliveryDays ?? "");
    setPaymentTerms(existing?.paymentTerms ?? "");
    setValidUntil(toDateInput(existing?.validUntil));
    setRemarks(existing?.remarks ?? "");
  };

  useEffect(() => {
    if (open) fill(vendorId ?? rfq.vendors[0]?._id ?? "");
    // Refill only when the dialog opens or the chosen vendor changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, vendorId]);

  const quoted = rfq.lines.filter(line => lines[line._id]?.rate !== "" && lines[line._id]?.rate !== undefined);
  const valid = !!vendor && quoted.length > 0 && quoted.every(line => Number(lines[line._id].rate) > 0);
  const landedTotal = round2(quoted.reduce((sum, line) => {
    const q = lines[line._id];
    return sum + Number(q.rate) * (1 + Number(q.gstRate) / 100) * line.quantity;
  }, 0));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await supplyAPI.recordQuote(rfq._id, {
        vendor,
        lines: quoted.map(line => ({ line: line._id, rate: Number(lines[line._id].rate), gstRate: Number(lines[line._id].gstRate) })),
        deliveryDays: deliveryDays === "" ? undefined : deliveryDays,
        paymentTerms: paymentTerms.trim() || undefined,
        validUntil: validUntil || undefined,
        remarks: remarks.trim() || undefined,
      });
      toast.success("Quote recorded");
      onSaved(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not record the quote"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record quote · {rfq.rfqNumber}</DialogTitle>
          <DialogDescription>Rates exclude GST. Leave a line blank if the vendor did not quote it. Recording again replaces the vendor&apos;s earlier quote.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="quote-vendor">Vendor</Label>
          <Select value={vendor} onValueChange={fill}>
            <SelectTrigger id="quote-vendor"><SelectValue placeholder="Choose a vendor" /></SelectTrigger>
            <SelectContent>
              {rfq.vendors.map(v => (
                <SelectItem key={v._id} value={v._id}>
                  {vendorLabel(v)}{rfq.quotes.some(q => q.vendor._id === v._id) ? " (quoted)" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="w-[140px]">Rate</TableHead>
                <TableHead className="w-[110px]">GST</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rfq.lines.map(line => (
                <TableRow key={line._id}>
                  <TableCell>
                    <div className="font-medium">{line.item.code}</div>
                    <div className="text-xs text-muted-foreground">{line.item.name}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(line.quantity)} {line.item.unit}</TableCell>
                  <TableCell>
                    <Input
                      type="number" min={0} step="any" aria-label={`Rate for ${line.item.code}`}
                      value={lines[line._id]?.rate ?? ""}
                      onChange={e => setLines(prev => ({ ...prev, [line._id]: { ...prev[line._id], rate: numberOrEmpty(e.target.value) } }))}
                    />
                  </TableCell>
                  <TableCell>
                    <Select
                      value={lines[line._id]?.gstRate ?? "18"}
                      onValueChange={v => setLines(prev => ({ ...prev, [line._id]: { ...prev[line._id], gstRate: v } }))}
                    >
                      <SelectTrigger aria-label={`GST for ${line.item.code}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(reference?.gstRates ?? [0, 5, 12, 18, 28]).map(rate => <SelectItem key={rate} value={String(rate)}>{rate}%</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-right text-sm text-muted-foreground">Landed total of quoted lines {formatINR(landedTotal)}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="quote-days">Delivery days</Label>
            <Input id="quote-days" type="number" min={0} max={365} value={deliveryDays} onChange={e => setDeliveryDays(numberOrEmpty(e.target.value))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quote-valid">Valid until</Label>
            <Input id="quote-valid" type="date" value={validUntil} onChange={e => setValidUntil(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quote-terms">Payment terms</Label>
            <Input id="quote-terms" maxLength={200} value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} placeholder="e.g. 30 days credit" />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="quote-remarks">Remarks</Label>
            <Textarea id="quote-remarks" rows={2} maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save quote
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
