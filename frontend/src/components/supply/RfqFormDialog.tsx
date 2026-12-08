"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  supplyAPI, supplyError,
  type InventoryItem, type InventoryStore, type ProjectRef, type Rfq, type RfqInput, type VendorRef
} from "@/lib/api/supplyAPI";
import { formatQty, isPositive, numberOrEmpty, toDateInput, vendorLabel } from "./format";
import { ItemPicker, ProjectPicker, StorePicker, VendorPicker } from "./pickers";

/** A material request line to be sourced; its free-text name is matched to an item where possible. */
export interface SourceLine {
  materialRequest: string;
  mrLine: number;
  name: string;
  quantity: number;
  unit?: string;
  project?: ProjectRef | null;
}

interface Line {
  key: number;
  item: InventoryItem | null;
  quantity: number | "";
  remarks: string;
  source?: SourceLine;
}

let nextKey = 1;

/** Best guess at the item master entry for a request line: an exact name match, else the only match. */
const matchItem = async (name: string): Promise<InventoryItem | null> => {
  const found = (await supplyAPI.listItems({ q: name, active: "true", limit: 5 })).items;
  return found.find(i => i.name.trim().toLowerCase() === name.trim().toLowerCase()) ?? (found.length === 1 ? found[0] : null);
};

export function RfqFormDialog({
  open, rfq, sources, onClose, onSaved,
}: {
  open: boolean;
  /** Editing an existing RFQ; lines are locked once a quote is recorded. */
  rfq?: Rfq | null;
  /** New RFQ from approved material request lines. */
  sources?: SourceLine[];
  onClose: () => void;
  onSaved: (rfq: Rfq) => void;
}) {
  const [title, setTitle] = useState("");
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [store, setStore] = useState<InventoryStore | { _id: string; name: string; code: string } | null>(null);
  const [requiredBy, setRequiredBy] = useState("");
  const [terms, setTerms] = useState("");
  const [vendors, setVendors] = useState<VendorRef[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [saving, setSaving] = useState(false);
  const linesLocked = !!rfq && rfq.quotes.length > 0;
  const quotedVendors = new Set((rfq?.quotes ?? []).map(q => q.vendor._id));

  useEffect(() => {
    if (!open) return;
    if (rfq) {
      setTitle(rfq.title ?? "");
      setProject(rfq.project ?? null);
      setStore(rfq.deliveryStore ?? null);
      setRequiredBy(toDateInput(rfq.requiredBy));
      setTerms(rfq.terms ?? "");
      setVendors(rfq.vendors);
      setLines(rfq.lines.map(l => ({
        key: nextKey++,
        item: { ...l.item, gstRate: l.item.gstRate ?? 0 } as InventoryItem,
        quantity: l.quantity,
        remarks: l.remarks ?? "",
        source: l.materialRequest && l.mrLine !== undefined
          ? { materialRequest: l.materialRequest._id, mrLine: l.mrLine, name: l.materialRequest.items[l.mrLine]?.name ?? "", quantity: l.quantity }
          : undefined,
      })));
      return;
    }
    const projects = Array.from(new Map((sources ?? []).filter(s => s.project).map(s => [s.project!._id, s.project!])).values());
    setTitle("");
    setProject(projects.length === 1 ? projects[0] : null);
    setStore(null);
    setRequiredBy("");
    setTerms("");
    setVendors([]);
    const initial: Line[] = (sources ?? []).map(source => ({ key: nextKey++, item: null, quantity: source.quantity, remarks: "", source }));
    setLines(initial.length ? initial : [{ key: nextKey++, item: null, quantity: "", remarks: "" }]);
    // Matching only pre-fills the picker; if a lookup fails the line stays empty for the user to choose
    initial.forEach(line => {
      matchItem(line.source!.name)
        .then(item => item && setLines(prev => prev.map(l => (l.key === line.key && !l.item ? { ...l, item } : l))))
        .catch(() => undefined);
    });
  }, [open, rfq, sources]);

  const update = (key: number, patch: Partial<Line>) => setLines(prev => prev.map(l => (l.key === key ? { ...l, ...patch } : l)));

  const addVendor = (vendor: VendorRef | null) => {
    if (vendor && !vendors.some(v => v._id === vendor._id)) setVendors(prev => [...prev, vendor]);
  };

  const valid = lines.length > 0 && lines.every(l => l.item && isPositive(l.quantity));

  const save = async () => {
    const input: RfqInput = {
      title: title.trim() || undefined,
      project: project?._id ?? "",
      deliveryStore: store?._id ?? "",
      requiredBy: requiredBy || "",
      terms: terms.trim(),
      vendors: vendors.map(v => v._id),
    };
    if (!linesLocked) {
      input.lines = lines.map(l => ({
        item: l.item!._id,
        quantity: Number(l.quantity),
        materialRequest: l.source?.materialRequest,
        mrLine: l.source?.mrLine,
        remarks: l.remarks.trim() || undefined,
      }));
    }
    setSaving(true);
    try {
      const saved = rfq ? await supplyAPI.updateRfq(rfq._id, input) : await supplyAPI.createRfq(input);
      toast.success(rfq ? "RFQ updated" : `${saved.rfqNumber} created`);
      onSaved(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not save the RFQ"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{rfq ? `Edit ${rfq.rfqNumber}` : "New request for quotation"}</DialogTitle>
          <DialogDescription>
            {sources?.length
              ? "Lines come from approved material requests. Match each to an item from the item master."
              : "List the materials, choose the vendors to ask, then record their quotes."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rfq-title">Title</Label>
            <Input id="rfq-title" maxLength={150} value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Cement and steel for Block A" />
          </div>
          <div className="space-y-1.5">
            <Label>Project</Label>
            <ProjectPicker value={project} onChange={setProject} placeholder="No project" />
          </div>
          <div className="space-y-1.5">
            <Label>Delivery store</Label>
            <StorePicker value={store as InventoryStore | null} onChange={setStore} placeholder="Decide later" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rfq-required">Required by</Label>
            <Input id="rfq-required" type="date" value={requiredBy} onChange={e => setRequiredBy(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rfq-terms">Terms</Label>
            <Textarea id="rfq-terms" rows={2} maxLength={2000} value={terms} onChange={e => setTerms(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Vendors</Label>
          <VendorPicker value={null} onChange={addVendor} placeholder="Add a vendor" />
          {vendors.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {vendors.map(vendor => (
                <Badge key={vendor._id} variant="outline" className="gap-1 py-1">
                  {vendorLabel(vendor)}
                  {!quotedVendors.has(vendor._id) && (
                    <button type="button" aria-label={`Remove ${vendor.name}`} onClick={() => setVendors(prev => prev.filter(v => v._id !== vendor._id))}>
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </Badge>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Lines{linesLocked ? " (locked: quotes recorded)" : ""}</Label>
            {!linesLocked && (
              <Button variant="outline" size="sm" className="gap-1" onClick={() => setLines(prev => [...prev, { key: nextKey++, item: null, quantity: "", remarks: "" }])} disabled={lines.length >= 100}>
                <Plus className="h-4 w-4" /> Add line
              </Button>
            )}
          </div>
          {lines.map(line => (
            <div key={line.key} className="grid items-start gap-2 rounded-md border p-2 sm:grid-cols-[1fr_110px_1fr_auto]">
              <div className="min-w-0 space-y-1">
                <ItemPicker value={line.item} onChange={item => update(line.key, { item })} disabled={linesLocked} />
                {line.source && (
                  <p className="truncate text-xs text-muted-foreground">
                    Requested: {line.source.name} · {formatQty(line.source.quantity)} {line.source.unit ?? ""}
                  </p>
                )}
              </div>
              <Input
                type="number" min={0} step="any" aria-label="Quantity" placeholder={`Qty${line.item ? ` (${line.item.unit})` : ""}`}
                disabled={linesLocked} value={line.quantity} onChange={e => update(line.key, { quantity: numberOrEmpty(e.target.value) })}
              />
              <Input placeholder="Remarks" maxLength={200} aria-label="Remarks" disabled={linesLocked} value={line.remarks} onChange={e => update(line.key, { remarks: e.target.value })} />
              <Button
                variant="ghost" size="icon" aria-label="Remove line"
                disabled={linesLocked || lines.length === 1}
                onClick={() => setLines(prev => prev.filter(l => l.key !== line.key))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {rfq ? "Save" : "Create RFQ"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
