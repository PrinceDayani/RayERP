"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  supplyAPI, supplyError,
  type InventoryItem, type InventoryStore, type PoInput, type ProjectRef, type PurchaseOrder, type PurchaseOrderDetail, type VendorRef
} from "@/lib/api/supplyAPI";
import { formatINR, isPositive, lineTax, numberOrEmpty, round2, toDateInput, todayLocal } from "./format";
import { ItemPicker, ProjectPicker, StorePicker, VendorPicker } from "./pickers";
import { useReference } from "./useReference";
import { taxTypeFor, VendorTaxFields, vendorTaxInput, vendorTaxValid, type VendorTax } from "./VendorTaxFields";

interface Line {
  key: number;
  item: InventoryItem | null;
  quantity: number | "";
  rate: number | "";
  gstRate: string;
  rfqLine?: string;
}

let nextKey = 1;
const blankLine = (): Line => ({ key: nextKey++, item: null, quantity: "", rate: "", gstRate: "" });

/** Create a draft purchase order, or edit one still in draft. */
export function PoForm({ po, onSaved, onCancel }: { po?: PurchaseOrderDetail; onSaved: (po: PurchaseOrder) => void; onCancel: () => void }) {
  const reference = useReference();
  const [vendor, setVendor] = useState<VendorRef | null>(po?.vendor ?? null);
  const [vendorTouched, setVendorTouched] = useState(!po);
  const [tax, setTax] = useState<VendorTax>({ gstin: po?.vendorGstin ?? "", stateCode: po?.vendorStateCode ?? "" });
  const [store, setStore] = useState<InventoryStore | null>((po?.deliveryStore as unknown as InventoryStore) ?? null);
  const [project, setProject] = useState<ProjectRef | null>(po?.project ?? null);
  const [poDate, setPoDate] = useState(po ? toDateInput(po.poDate) : todayLocal());
  const [expectedDelivery, setExpectedDelivery] = useState(toDateInput(po?.expectedDelivery));
  const [paymentTerms, setPaymentTerms] = useState(po?.paymentTerms ?? "");
  const [terms, setTerms] = useState(po?.terms ?? "");
  const [notes, setNotes] = useState(po?.notes ?? "");
  const [lines, setLines] = useState<Line[]>(() => po
    ? po.lines.map(l => ({
      key: nextKey++,
      item: { ...l.item, gstRate: l.gstRate } as InventoryItem,
      quantity: l.quantity,
      rate: l.rate,
      gstRate: String(l.gstRate),
      rfqLine: l.rfqLine,
    }))
    : [blankLine()]);
  const [saving, setSaving] = useState(false);

  // A store that belongs to a project suggests that project
  useEffect(() => {
    if (store?.project && typeof store.project === "object" && !project) setProject(store.project);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  const update = (key: number, patch: Partial<Line>) => setLines(prev => prev.map(l => (l.key === key ? { ...l, ...patch } : l)));

  const taxType = taxTypeFor(reference?.company.stateCode ?? "", tax.stateCode);
  const computed = lines.map(line => {
    const ready = line.item && isPositive(line.quantity) && isPositive(line.rate) && line.gstRate !== "";
    return ready && taxType ? lineTax(Number(line.quantity), Number(line.rate), Number(line.gstRate), taxType) : null;
  });
  const sum = (pick: (t: NonNullable<(typeof computed)[number]>) => number) => round2(computed.reduce((acc, t) => acc + (t ? pick(t) : 0), 0));
  const totals = { taxable: sum(t => t.taxableValue), cgst: sum(t => t.cgst), sgst: sum(t => t.sgst), igst: sum(t => t.igst), total: sum(t => t.total) };

  const linesValid = lines.length > 0 && lines.every(l => l.item && isPositive(l.quantity) && isPositive(l.rate) && l.gstRate !== "");
  const valid = !!vendor && !!store && vendorTaxValid(tax) && linesValid && !!reference?.company.stateCode;

  const save = async () => {
    if (!vendor || !store) return;
    const input: PoInput = {
      vendor: vendor._id,
      ...vendorTaxInput(tax, reference?.states ?? []),
      deliveryStore: store._id,
      project: project?._id,
      poDate,
      expectedDelivery: expectedDelivery || undefined,
      paymentTerms: paymentTerms.trim() || undefined,
      terms: terms.trim() || undefined,
      notes: notes.trim() || undefined,
      lines: lines.map(l => ({
        item: l.item!._id, quantity: Number(l.quantity), rate: Number(l.rate), gstRate: Number(l.gstRate), rfqLine: l.rfqLine,
      })),
    };
    setSaving(true);
    try {
      const saved = po ? await supplyAPI.updatePurchaseOrder(po._id, input) : await supplyAPI.createPurchaseOrder(input);
      toast.success(po ? "Purchase order updated" : `${saved.poNumber} saved as draft`);
      onSaved(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not save the purchase order"));
    } finally {
      setSaving(false);
    }
  };

  const intra = taxType === "INTRA";

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">{po ? `Edit ${po.poNumber}` : "New purchase order"}</CardTitle>
          <CardDescription>Saved as a draft. Submit it for approval when ready; an approver other than the creator must approve it.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Vendor</Label>
              <VendorPicker value={vendor} onChange={v => { setVendor(v); setVendorTouched(true); }} clearable={false} />
            </div>
          </div>
          <VendorTaxFields vendorId={vendor?._id} value={tax} onChange={setTax} prefill={vendorTouched} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Delivery store</Label>
              <StorePicker value={store} onChange={setStore} clearable={false} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Project</Label>
              <ProjectPicker value={project} onChange={setProject} placeholder="The store's project, if any" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-date">PO date</Label>
              <Input id="po-date" type="date" max={todayLocal()} value={poDate} onChange={e => setPoDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-delivery">Expected delivery</Label>
              <Input id="po-delivery" type="date" value={expectedDelivery} onChange={e => setExpectedDelivery(e.target.value)} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="po-payment">Payment terms</Label>
              <Input id="po-payment" maxLength={300} value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} placeholder="e.g. 30 days from delivery" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div>
            <CardTitle className="text-base">Lines</CardTitle>
            <CardDescription>{taxType ? (intra ? "CGST + SGST" : "IGST") : "Choose the vendor state to work out GST"}</CardDescription>
          </div>
          <Button variant="outline" size="sm" className="gap-1" onClick={() => setLines(prev => [...prev, blankLine()])} disabled={lines.length >= 100}>
            <Plus className="h-4 w-4" /> Add line
          </Button>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[260px]">Item</TableHead>
                  <TableHead className="w-[120px]">Quantity</TableHead>
                  <TableHead className="w-[130px]">Rate</TableHead>
                  <TableHead className="w-[100px]">GST</TableHead>
                  <TableHead className="text-right">Taxable</TableHead>
                  <TableHead className="text-right">{intra ? "CGST + SGST" : "IGST"}</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((line, index) => {
                  const t = computed[index];
                  return (
                    <TableRow key={line.key}>
                      <TableCell>
                        <ItemPicker
                          value={line.item}
                          clearable={false}
                          onChange={item => update(line.key, { item, gstRate: item ? String(item.gstRate) : "", rfqLine: undefined })}
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number" min={0} step="any" aria-label="Quantity" placeholder={line.item?.unit ?? ""}
                          value={line.quantity} onChange={e => update(line.key, { quantity: numberOrEmpty(e.target.value) })}
                        />
                      </TableCell>
                      <TableCell>
                        <Input type="number" min={0} step="any" aria-label="Rate" value={line.rate} onChange={e => update(line.key, { rate: numberOrEmpty(e.target.value) })} />
                      </TableCell>
                      <TableCell>
                        <Select value={line.gstRate} onValueChange={v => update(line.key, { gstRate: v })}>
                          <SelectTrigger aria-label="GST rate"><SelectValue placeholder="—" /></SelectTrigger>
                          <SelectContent>
                            {(reference?.gstRates ?? []).map(rate => <SelectItem key={rate} value={String(rate)}>{rate}%</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{t ? formatINR(t.taxableValue) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{t ? formatINR(t.cgst + t.sgst + t.igst) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{t ? formatINR(t.total) : "—"}</TableCell>
                      <TableCell>
                        <Button variant="ghost" size="icon" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(prev => prev.filter(l => l.key !== line.key))}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={4} className="text-right font-medium">Totals</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(totals.taxable)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {intra ? `${formatINR(totals.cgst)} + ${formatINR(totals.sgst)}` : formatINR(totals.igst)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatINR(totals.total)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="po-terms">Terms and conditions</Label>
            <Textarea id="po-terms" rows={4} maxLength={4000} value={terms} onChange={e => setTerms(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="po-notes">Internal notes</Label>
            <Textarea id="po-notes" rows={4} maxLength={1000} value={notes} onChange={e => setNotes(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>
        <Button onClick={save} disabled={saving || !valid} className="gap-2">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          {po ? "Save changes" : "Save draft"}
        </Button>
      </div>
    </div>
  );
}
