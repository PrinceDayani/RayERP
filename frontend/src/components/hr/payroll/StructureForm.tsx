"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatINR, type StructureInput } from "@/lib/api/hr/payrollAPI";

// Amounts are held as typed text and converted on save.
export interface StructureDraft {
  id?: string;
  effectiveFrom: string;
  basic: string;
  da: string;
  hra: string;
  conveyance: string;
  specialAllowance: string;
  otherAllowances: { name: string; amount: string }[];
  pfApplicable: boolean;
  esiApplicable: boolean;
  esiIpNumber: string;
  ptState: string;
  remarks: string;
}

const FIXED: [keyof StructureDraft, string][] = [
  ["basic", "Basic"],
  ["da", "Dearness Allowance (DA)"],
  ["hra", "House Rent Allowance (HRA)"],
  ["conveyance", "Conveyance"],
  ["specialAllowance", "Special Allowance"],
];

const num = (v: string) => Number(v) || 0;

export const draftGross = (d: StructureDraft) =>
  num(d.basic) + num(d.da) + num(d.hra) + num(d.conveyance) + num(d.specialAllowance) + d.otherAllowances.reduce((t, a) => t + num(a.amount), 0);

export const draftToInput = (d: StructureDraft): StructureInput => ({
  effectiveFrom: d.effectiveFrom,
  basic: num(d.basic),
  da: num(d.da),
  hra: num(d.hra),
  conveyance: num(d.conveyance),
  specialAllowance: num(d.specialAllowance),
  otherAllowances: d.otherAllowances.filter(a => a.name.trim()).map(a => ({ name: a.name.trim(), amount: num(a.amount) })),
  pfApplicable: d.pfApplicable,
  esiApplicable: d.esiApplicable,
  esiIpNumber: d.esiIpNumber.trim() || undefined,
  ptState: d.ptState.trim() || undefined,
  remarks: d.remarks.trim() || undefined,
});

/** Add or edit one salary revision. */
export function StructureForm({ draft, onClose, onSave }: {
  draft: StructureDraft | null;
  onClose: () => void;
  onSave: (draft: StructureDraft) => Promise<void>;
}) {
  const [form, setForm] = useState<StructureDraft | null>(draft);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(draft), [draft]);

  const submit = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  const setAllowance = (i: number, field: "name" | "amount", value: string) =>
    form && setForm({ ...form, otherAllowances: form.otherAllowances.map((a, idx) => (idx === i ? { ...a, [field]: value } : a)) });

  return (
    <Dialog open={!!draft} onOpenChange={o => !o && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{draft?.id ? "Edit salary revision" : "New salary revision"}</DialogTitle>
          <DialogDescription>Monthly amounts. A revision applies from the first of its month; a mid-month change is paid through arrears.</DialogDescription>
        </DialogHeader>
        {form && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="effective-from">Effective from (month)</Label>
                <Input id="effective-from" type="month" value={form.effectiveFrom} onChange={e => setForm({ ...form, effectiveFrom: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label>Monthly gross</Label>
                <p className="flex h-10 items-center text-lg font-semibold tabular-nums">{formatINR(draftGross(form))}</p>
              </div>
              {FIXED.map(([field, label]) => (
                <div key={field} className="space-y-1.5">
                  <Label htmlFor={`structure-${field}`}>{label}</Label>
                  <Input id={`structure-${field}`} type="number" min={0} step="any" value={form[field] as string}
                    onChange={e => setForm({ ...form, [field]: e.target.value })} />
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Other allowances</Label>
                <Button variant="outline" size="sm" className="gap-1.5" disabled={form.otherAllowances.length >= 10}
                  onClick={() => setForm({ ...form, otherAllowances: [...form.otherAllowances, { name: "", amount: "" }] })}>
                  <Plus className="h-4 w-4" /> Add
                </Button>
              </div>
              {form.otherAllowances.map((a, i) => (
                <div key={i} className="flex items-center gap-2">
                  <Input placeholder="Name" maxLength={60} value={a.name} onChange={e => setAllowance(i, "name", e.target.value)} aria-label="Allowance name" />
                  <Input className="w-36" type="number" min={0} step="any" placeholder="Amount" value={a.amount}
                    onChange={e => setAllowance(i, "amount", e.target.value)} aria-label="Allowance amount" />
                  <Button variant="ghost" size="icon" aria-label="Remove allowance"
                    onClick={() => setForm({ ...form, otherAllowances: form.otherAllowances.filter((_, idx) => idx !== i) })}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </div>
              ))}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <Switch id="pf-applicable" checked={form.pfApplicable} onCheckedChange={v => setForm({ ...form, pfApplicable: v })} />
                <Label htmlFor="pf-applicable">PF applicable</Label>
              </div>
              <div className="flex items-center gap-3">
                <Switch id="esi-applicable" checked={form.esiApplicable} onCheckedChange={v => setForm({ ...form, esiApplicable: v })} />
                <Label htmlFor="esi-applicable">ESI applicable</Label>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="esi-ip">ESI IP number</Label>
                <Input id="esi-ip" inputMode="numeric" maxLength={10} placeholder="10 digits" value={form.esiIpNumber}
                  onChange={e => setForm({ ...form, esiIpNumber: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pt-state">PT state</Label>
                <Input id="pt-state" maxLength={60} placeholder="Blank: work location's state" value={form.ptState}
                  onChange={e => setForm({ ...form, ptState: e.target.value })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="structure-remarks">Remarks</Label>
                <Input id="structure-remarks" maxLength={300} value={form.remarks} onChange={e => setForm({ ...form, remarks: e.target.value })} />
              </div>
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={submit} disabled={saving || !form?.effectiveFrom || !(num(form?.basic || "") > 0)} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
