"use client";

import { useEffect } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supplyAPI, type TaxType } from "@/lib/api/supplyAPI";
import { gstinStateCode } from "./format";
import { useReference } from "./useReference";

export interface VendorTax { gstin: string; stateCode: string }

export const taxTypeFor = (companyStateCode: string, vendorStateCode: string): TaxType | undefined =>
  companyStateCode && vendorStateCode ? (companyStateCode === vendorStateCode ? "INTRA" : "INTER") : undefined;

/** The request body fields the API reads to split GST. */
export const vendorTaxInput = (value: VendorTax, states: { code: string; name: string }[]) => ({
  vendorGstin: value.gstin.trim().toUpperCase() || undefined,
  vendorState: states.find(s => s.code === value.stateCode)?.name,
});

/**
 * Vendor GSTIN and state. Pre-filled from the vendor's last PO or the state in their contact
 * address; the state decides CGST + SGST (same state as the company) or IGST.
 */
export function VendorTaxFields({
  vendorId, value, onChange, prefill = true,
}: {
  vendorId?: string;
  value: VendorTax;
  onChange: (value: VendorTax) => void;
  /** Load the vendor's saved GSTIN and state when the vendor changes. */
  prefill?: boolean;
}) {
  const reference = useReference();
  const states = reference?.states ?? [];
  const company = reference?.company;

  useEffect(() => {
    if (!vendorId || !prefill || !reference) return;
    let live = true;
    supplyAPI.vendorTaxProfile(vendorId)
      .then(profile => {
        if (!live) return;
        const code = gstinStateCode(profile.vendorGstin) ?? reference.states.find(s => s.name === profile.vendorState)?.code ?? "";
        onChange({ gstin: profile.vendorGstin, stateCode: code });
      })
      .catch(() => live && onChange({ gstin: "", stateCode: "" }));
    return () => { live = false; };
    // Only a change of vendor should re-fill; onChange is recreated each render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorId, prefill, reference]);

  const setGstin = (gstin: string) => {
    const upper = gstin.toUpperCase();
    const code = gstinStateCode(upper);
    onChange({ gstin: upper, stateCode: code ?? value.stateCode });
  };

  const gstinCode = gstinStateCode(value.gstin);
  const mismatch = !!gstinCode && !!value.stateCode && gstinCode !== value.stateCode;
  const taxType = taxTypeFor(company?.stateCode ?? "", value.stateCode);

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="vendor-gstin">Vendor GSTIN</Label>
        <Input id="vendor-gstin" maxLength={15} value={value.gstin} onChange={e => setGstin(e.target.value)} placeholder="Optional for unregistered vendors" />
        {value.gstin && !gstinCode && <p className="text-xs text-destructive">Not a valid 15-character GSTIN</p>}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="vendor-state">Vendor state</Label>
        <Select value={value.stateCode} onValueChange={code => onChange({ ...value, stateCode: code })}>
          <SelectTrigger id="vendor-state"><SelectValue placeholder="Choose the state" /></SelectTrigger>
          <SelectContent>
            {states.map(s => <SelectItem key={s.code} value={s.code}>{s.code} · {s.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {mismatch && <p className="text-xs text-destructive">The GSTIN belongs to another state</p>}
      </div>
      <p className="text-xs text-muted-foreground sm:col-span-2">
        {!company?.stateCode
          ? "Set the company GSTIN or state in Organization > Profile before raising purchase orders."
          : !taxType
            ? `Company state: ${company.state}. Choose the vendor state to split GST.`
            : taxType === "INTRA"
              ? `Same state as the company (${company.state}): CGST + SGST.`
              : `Vendor outside ${company.state}: IGST.`}
      </p>
    </div>
  );
}

export const vendorTaxValid = (value: VendorTax) =>
  !!value.stateCode && (!value.gstin || (!!gstinStateCode(value.gstin) && gstinStateCode(value.gstin) === value.stateCode));
