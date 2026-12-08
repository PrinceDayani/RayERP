"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supplyAPI, supplyError, type InventoryStore, type PurchaseOrder, type Rfq } from "@/lib/api/supplyAPI";
import { formatINR, toDateInput, vendorLabel } from "./format";
import { StorePicker } from "./pickers";
import { useReference } from "./useReference";
import { VendorTaxFields, vendorTaxInput, vendorTaxValid, type VendorTax } from "./VendorTaxFields";

/** Award the RFQ to one vendor; the API raises a draft PO from that vendor's quote. */
export function AwardDialog({
  open, rfq, onClose, onAwarded,
}: {
  open: boolean;
  rfq: Rfq;
  onClose: () => void;
  onAwarded: (po: PurchaseOrder) => void;
}) {
  const reference = useReference();
  const quotedVendors = rfq.quotes.map(q => q.vendor);
  const [vendor, setVendor] = useState("");
  const [tax, setTax] = useState<VendorTax>({ gstin: "", stateCode: "" });
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [expectedDelivery, setExpectedDelivery] = useState("");
  const [paymentTerms, setPaymentTerms] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial = rfq.comparison.lowestCompleteVendorId ?? rfq.comparison.vendors[0]?.vendorId ?? "";
    setVendor(initial);
    setStore((rfq.deliveryStore as InventoryStore | null | undefined) ?? null);
    setExpectedDelivery(toDateInput(rfq.requiredBy));
  }, [open, rfq]);

  useEffect(() => {
    setPaymentTerms(rfq.quotes.find(q => q.vendor._id === vendor)?.paymentTerms ?? "");
  }, [vendor, rfq]);

  const totals = rfq.comparison.vendors.find(v => v.vendorId === vendor);
  const valid = !!vendor && !!store && vendorTaxValid(tax);

  const award = async () => {
    setSaving(true);
    try {
      const result = await supplyAPI.awardRfq(rfq._id, {
        vendor,
        ...vendorTaxInput(tax, reference?.states ?? []),
        deliveryStore: store?._id,
        expectedDelivery: expectedDelivery || undefined,
        paymentTerms: paymentTerms.trim() || undefined,
      });
      toast.success(`Awarded; draft ${result.purchaseOrder.poNumber} raised`);
      onAwarded(result.purchaseOrder);
    } catch (error) {
      toast.error(supplyError(error, "Could not award the RFQ"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Award {rfq.rfqNumber}</DialogTitle>
          <DialogDescription>
            Raises a draft purchase order with the lines this vendor quoted, at their rates and GST. It then goes through submit and approval as usual.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="award-vendor">Vendor</Label>
            <Select value={vendor} onValueChange={setVendor}>
              <SelectTrigger id="award-vendor"><SelectValue placeholder="Choose a vendor" /></SelectTrigger>
              <SelectContent>
                {quotedVendors.map(v => {
                  const t = rfq.comparison.vendors.find(c => c.vendorId === v._id);
                  return (
                    <SelectItem key={v._id} value={v._id}>
                      {vendorLabel(v)}{t ? ` · ${formatINR(t.landedTotal)}${t.lowest ? " (lowest)" : ""}${t.complete ? "" : " (partial)"}` : ""}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
            {totals && !totals.complete && (
              <p className="text-xs text-amber-600 dark:text-amber-400">This vendor quoted {totals.quotedLines} of {rfq.lines.length} lines; only those go on the PO.</p>
            )}
          </div>
          <VendorTaxFields vendorId={vendor} value={tax} onChange={setTax} />
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Delivery store</Label>
              <StorePicker value={store} onChange={setStore} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="award-delivery">Expected delivery</Label>
              <Input id="award-delivery" type="date" value={expectedDelivery} onChange={e => setExpectedDelivery(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="award-terms">Payment terms</Label>
              <Input id="award-terms" maxLength={300} value={paymentTerms} onChange={e => setPaymentTerms(e.target.value)} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={award} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Award and raise PO
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
