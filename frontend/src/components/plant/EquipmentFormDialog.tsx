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
import {
  EQUIPMENT_CATEGORIES, plantAPI, plantError,
  type Equipment, type EquipmentCategory, type EquipmentInput, type MeterType, type RateBasis
} from "@/lib/api/plantAPI";
import { CATEGORY_LABELS, RATE_LABELS } from "./format";
import { useLookup } from "./useLookup";

interface FormState {
  code: string;
  name: string;
  category: EquipmentCategory;
  make: string;
  machineModel: string;
  registrationNumber: string;
  serialNumber: string;
  year: string;
  meterType: MeterType;
  ownership: "owned" | "hired";
  vendor: string;
  vendorState: string;
  vendorGstin: string;
  rateBasis: RateBasis;
  rate: string;
  minimumBilling: string;
  gstRate: string;
  purchaseValue: string;
  purchaseDate: string;
  notes: string;
}

const fromEquipment = (e?: Equipment | null): FormState => {
  const vendor = e?.hire?.vendor;
  return {
    code: e?.code || "",
    name: e?.name || "",
    category: e?.category || "excavator",
    make: e?.make || "",
    machineModel: e?.machineModel || "",
    registrationNumber: e?.registrationNumber || "",
    serialNumber: e?.serialNumber || "",
    year: e?.year ? String(e.year) : "",
    meterType: e?.meterType || "hours",
    ownership: e?.ownership || "owned",
    vendor: typeof vendor === "object" && vendor ? vendor._id : (vendor as string) || "",
    vendorState: e?.hire?.vendorState || "",
    vendorGstin: e?.hire?.vendorGstin || "",
    rateBasis: e?.hire?.rateBasis || "hour",
    rate: e?.hire?.rate !== undefined ? String(e.hire.rate) : "",
    minimumBilling: e?.hire?.minimumBilling ? String(e.hire.minimumBilling) : "",
    gstRate: e?.hire?.gstRate !== undefined ? String(e.hire.gstRate) : "18",
    purchaseValue: e?.purchaseValue !== undefined && e?.purchaseValue !== null ? String(e.purchaseValue) : "",
    purchaseDate: e?.purchaseDate || "",
    notes: e?.notes || "",
  };
};

const toInput = (f: FormState): EquipmentInput => ({
  ...(f.code.trim() ? { code: f.code.trim() } : {}),
  name: f.name,
  category: f.category,
  make: f.make,
  machineModel: f.machineModel,
  registrationNumber: f.registrationNumber,
  serialNumber: f.serialNumber,
  year: f.year ? Number(f.year) : null,
  meterType: f.meterType,
  ownership: f.ownership,
  ...(f.ownership === "hired"
    ? {
        hire: {
          vendor: f.vendor,
          vendorState: f.vendorState,
          vendorGstin: f.vendorGstin,
          rateBasis: f.rateBasis,
          rate: f.rate === "" ? undefined : Number(f.rate),
          minimumBilling: f.minimumBilling === "" ? 0 : Number(f.minimumBilling),
          gstRate: f.gstRate === "" ? undefined : Number(f.gstRate),
        },
      }
    : { purchaseValue: f.purchaseValue === "" ? null : Number(f.purchaseValue), purchaseDate: f.purchaseDate }),
  notes: f.notes,
});

function Field({ label, children, wide, hint }: { label: string; children: React.ReactNode; wide?: boolean; hint?: string }) {
  return (
    <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}>
      <Label>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function EquipmentFormDialog({
  open, equipment, onClose, onSaved,
}: { open: boolean; equipment?: Equipment | null; onClose: () => void; onSaved: (saved: Equipment) => void }) {
  const [form, setForm] = useState<FormState>(fromEquipment(equipment));
  const [saving, setSaving] = useState(false);
  const vendors = useLookup(() => plantAPI.vendors(), open && form.ownership === "hired");

  useEffect(() => {
    if (open) setForm(fromEquipment(equipment));
  }, [open, equipment]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm(prev => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      const saved = equipment
        ? await plantAPI.updateEquipment(equipment._id, toInput(form))
        : await plantAPI.createEquipment(toInput(form));
      toast.success(equipment ? "Equipment updated" : `Registered ${saved.code}`);
      onSaved(saved);
    } catch (error) {
      toast.error(plantError(error, "Could not save the equipment"));
    } finally {
      setSaving(false);
    }
  };

  const unit = form.rateBasis === "day" ? "days" : "hours";

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{equipment ? `Edit ${equipment.code}` : "Register equipment"}</DialogTitle>
          <DialogDescription>Owned machines carry purchase details; hired machines carry the vendor and hire terms used for hire bills.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Code" hint={equipment ? undefined : "Leave blank to number it automatically (EQ-…)"}>
            <Input value={form.code} onChange={e => set("code", e.target.value.toUpperCase())} placeholder={equipment ? "" : "Auto"} />
          </Field>
          <Field label="Name">
            <Input value={form.name} onChange={e => set("name", e.target.value)} />
          </Field>
          <Field label="Category">
            <Select value={form.category} onValueChange={v => set("category", v as EquipmentCategory)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {EQUIPMENT_CATEGORIES.map(c => <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Meter" hint="Hour meter for machines, odometer for vehicles">
            <Select value={form.meterType} onValueChange={v => set("meterType", v as MeterType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="hours">Hour meter</SelectItem>
                <SelectItem value="km">Odometer (km)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Make"><Input value={form.make} onChange={e => set("make", e.target.value)} /></Field>
          <Field label="Model"><Input value={form.machineModel} onChange={e => set("machineModel", e.target.value)} /></Field>
          <Field label="Registration number"><Input value={form.registrationNumber} onChange={e => set("registrationNumber", e.target.value.toUpperCase())} /></Field>
          <Field label="Serial / chassis number"><Input value={form.serialNumber} onChange={e => set("serialNumber", e.target.value)} /></Field>
          <Field label="Year of manufacture"><Input type="number" inputMode="numeric" value={form.year} onChange={e => set("year", e.target.value)} /></Field>
          <Field label="Ownership">
            <Select value={form.ownership} onValueChange={v => set("ownership", v as "owned" | "hired")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="owned">Owned</SelectItem>
                <SelectItem value="hired">Hired</SelectItem>
              </SelectContent>
            </Select>
          </Field>

          {form.ownership === "owned" ? (
            <>
              <Field label="Purchase value (₹)"><Input type="number" min={0} value={form.purchaseValue} onChange={e => set("purchaseValue", e.target.value)} /></Field>
              <Field label="Purchase date"><Input type="date" value={form.purchaseDate} onChange={e => set("purchaseDate", e.target.value)} /></Field>
            </>
          ) : (
            <>
              <Field label="Vendor" wide hint="Contacts marked as vendors">
                <Select value={form.vendor} onValueChange={v => set("vendor", v)}>
                  <SelectTrigger><SelectValue placeholder={vendors === null ? "Loading…" : vendors.length ? "Choose a vendor" : "No vendor contacts"} /></SelectTrigger>
                  <SelectContent>
                    {(vendors || []).map(v => <SelectItem key={v._id} value={v._id}>{v.name}{v.company ? ` · ${v.company}` : ""}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label="Vendor state" hint="Decides CGST + SGST or IGST on hire bills">
                <Input value={form.vendorState} onChange={e => set("vendorState", e.target.value)} />
              </Field>
              <Field label="Vendor GSTIN"><Input value={form.vendorGstin} onChange={e => set("vendorGstin", e.target.value.toUpperCase())} /></Field>
              <Field label="Rate basis">
                <Select value={form.rateBasis} onValueChange={v => set("rateBasis", v as RateBasis)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {(Object.keys(RATE_LABELS) as RateBasis[]).map(b => <SelectItem key={b} value={b}>{RATE_LABELS[b]}</SelectItem>)}
                  </SelectContent>
                </Select>
              </Field>
              <Field label={`Rate (₹ ${RATE_LABELS[form.rateBasis]})`}>
                <Input type="number" min={0} value={form.rate} onChange={e => set("rate", e.target.value)} />
              </Field>
              {form.rateBasis !== "month" && (
                <Field label={`Minimum billing (${unit} per month)`} hint="Pro-rated for part months on hire; 0 for none">
                  <Input type="number" min={0} value={form.minimumBilling} onChange={e => set("minimumBilling", e.target.value)} />
                </Field>
              )}
              <Field label="GST rate (%)"><Input type="number" min={0} max={28} value={form.gstRate} onChange={e => set("gstRate", e.target.value)} /></Field>
            </>
          )}

          <Field label="Notes" wide>
            <Textarea rows={2} value={form.notes} onChange={e => set("notes", e.target.value)} />
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
