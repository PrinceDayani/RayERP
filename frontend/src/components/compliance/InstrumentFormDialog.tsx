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
  ISSUER_LABELS, KIND_LABELS, TYPES_BY_KIND, TYPE_LABELS,
  complianceAPI, dayInput, errorMessage, kindOf,
  type Instrument, type InstrumentInput, type InstrumentKind, type InstrumentType
} from "@/lib/api/complianceAPI";
import { LinkPicker, type PickedLink } from "./LinkPicker";

interface InstrumentFormDialogProps {
  open: boolean;
  /** The record to edit; absent to add a new one. */
  instrument?: Instrument | null;
  onClose: () => void;
  onSaved: (instrument: Instrument) => void;
}

type Draft = Omit<InstrumentInput, "project" | "tender" | "contact"> & {
  project: PickedLink | null;
  tender: PickedLink | null;
  contact: PickedLink | null;
};

const emptyDraft = (): Draft => ({
  type: "performance-bg",
  number: "",
  issuer: "",
  beneficiary: "",
  description: "",
  amount: "",
  issueDate: "",
  validTill: "",
  claimPeriodEnd: "",
  project: null,
  tender: null,
  contact: null,
});

const draftFrom = (i: Instrument): Draft => ({
  type: i.type,
  number: i.number,
  issuer: i.issuer,
  beneficiary: i.beneficiary || "",
  description: i.description || "",
  amount: i.amount !== undefined && i.amount !== null ? String(i.amount) : "",
  issueDate: dayInput(i.issueDate),
  validTill: dayInput(i.validTill),
  claimPeriodEnd: dayInput(i.claimPeriodEnd),
  project: i.project ? { id: i.project._id, label: i.project.jobNumber ? `${i.project.name} (${i.project.jobNumber})` : i.project.name } : null,
  tender: i.tender ? { id: i.tender._id, label: `${i.tender.title} (${i.tender.tenderNumber})` } : null,
  contact: i.contact ? { id: i.contact._id, label: i.contact.company ? `${i.contact.name} (${i.contact.company})` : i.contact.name } : null,
});

export function InstrumentFormDialog({ open, instrument, onClose, onSaved }: InstrumentFormDialogProps) {
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setDraft(instrument ? draftFrom(instrument) : emptyDraft());
  }, [open, instrument]);

  const kind = kindOf(draft.type);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(prev => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      const input: InstrumentInput = {
        ...draft,
        claimPeriodEnd: kind === "guarantee" ? draft.claimPeriodEnd : "",
        project: draft.project?.id || "",
        tender: draft.tender?.id || "",
        contact: draft.contact?.id || "",
      };
      const saved = instrument ? await complianceAPI.update(instrument._id, input) : await complianceAPI.create(input);
      toast.success(instrument ? "Instrument updated" : "Instrument added");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the instrument"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{instrument ? "Edit instrument" : "Add instrument"}</DialogTitle>
          <DialogDescription>Bank guarantees, insurance policies and statutory registrations. Amounts are in INR.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Category</Label>
            <Select
              value={kind}
              onValueChange={v => set("type", TYPES_BY_KIND[v as InstrumentKind][0])}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(KIND_LABELS) as InstrumentKind[]).map(k => <SelectItem key={k} value={k}>{KIND_LABELS[k]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={draft.type} onValueChange={v => set("type", v as InstrumentType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {TYPES_BY_KIND[kind].map(t => <SelectItem key={t} value={t}>{TYPE_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ci-number">{kind === "guarantee" ? "BG number" : kind === "insurance" ? "Policy number" : "Registration / licence number"} *</Label>
            <Input id="ci-number" value={draft.number} maxLength={100} onChange={e => set("number", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ci-issuer">{ISSUER_LABELS[kind]} *</Label>
            <Input id="ci-issuer" value={draft.issuer} maxLength={150} onChange={e => set("issuer", e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ci-beneficiary">Beneficiary</Label>
            <Input id="ci-beneficiary" value={draft.beneficiary} maxLength={200} onChange={e => set("beneficiary", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ci-amount">{kind === "insurance" ? "Sum insured (₹)" : "Amount (₹)"}{kind === "guarantee" ? " *" : ""}</Label>
            <Input id="ci-amount" type="number" min={0} step="0.01" inputMode="decimal" value={draft.amount} onChange={e => set("amount", e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ci-issue">Issue date</Label>
            <Input id="ci-issue" type="date" value={draft.issueDate} onChange={e => set("issueDate", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ci-valid">Valid till{kind === "licence" ? "" : " *"}</Label>
            <Input id="ci-valid" type="date" value={draft.validTill} onChange={e => set("validTill", e.target.value)} />
          </div>
          {kind === "guarantee" && (
            <div className="space-y-1.5">
              <Label htmlFor="ci-claim">Claim period end</Label>
              <Input id="ci-claim" type="date" value={draft.claimPeriodEnd} onChange={e => set("claimPeriodEnd", e.target.value)} />
            </div>
          )}

          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project</Label>
            <LinkPicker kind="project" placeholder="Not linked to a project" value={draft.project} onChange={v => set("project", v)} />
          </div>
          <div className="space-y-1.5">
            <Label>Tender</Label>
            <LinkPicker kind="tender" placeholder="Not linked to a tender" value={draft.tender} onChange={v => set("tender", v)} />
          </div>
          <div className="space-y-1.5">
            <Label>Contact</Label>
            <LinkPicker kind="contact" placeholder="No contact" value={draft.contact} onChange={v => set("contact", v)} />
          </div>
          {draft.tender && (draft.type === "bid-security" || draft.type === "performance-bg") && (
            <p className="text-xs text-muted-foreground sm:col-span-2">
              This record replaces the tender&apos;s own {draft.type === "bid-security" ? "EMD" : "performance guarantee"} line in the register.
            </p>
          )}

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ci-description">Notes</Label>
            <Textarea id="ci-description" rows={3} maxLength={1000} value={draft.description} onChange={e => set("description", e.target.value)} />
          </div>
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
