"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  supplyAPI, supplyError,
  type BoqItemOption, type InventoryItem, type InventoryStore, type MaterialIssue, type ProjectRef
} from "@/lib/api/supplyAPI";
import { isPositive, numberOrEmpty, todayLocal } from "./format";
import { ItemPicker, ProjectPicker, StorePicker } from "./pickers";
import { StockHint } from "./StockHint";

const NONE = "none";

interface Line { key: number; item: InventoryItem | null; quantity: number | ""; boqItem: string; activity: string }

let nextKey = 1;
const blankLine = (): Line => ({ key: nextKey++, item: null, quantity: "", boqItem: NONE, activity: "" });

/**
 * ISSUE: stock leaves the store for project work at average cost (Dr Material Consumption, Cr Inventory).
 * RETURN: unused material comes back from site at the rate it was issued, reversing the consumption.
 */
export function IssueDialog({
  open, kind, onClose, onPosted,
}: {
  open: boolean;
  kind: "ISSUE" | "RETURN";
  onClose: () => void;
  onPosted: (doc: MaterialIssue) => void;
}) {
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [date, setDate] = useState(todayLocal());
  const [issuedTo, setIssuedTo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState<Line[]>([blankLine()]);
  const [boqItems, setBoqItems] = useState<BoqItemOption[]>([]);
  const [saving, setSaving] = useState(false);
  const issue = kind === "ISSUE";

  useEffect(() => {
    if (!open) return;
    setStore(null);
    setProject(null);
    setDate(todayLocal());
    setIssuedTo("");
    setRemarks("");
    setLines([blankLine()]);
  }, [open]);

  // A site store's project is the usual destination
  useEffect(() => {
    if (store?.project && !project) setProject(store.project);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store]);

  useEffect(() => {
    setBoqItems([]);
    setLines(prev => prev.map(l => ({ ...l, boqItem: NONE })));
    if (!project || !issue) return;
    let live = true;
    supplyAPI.boqItems(project._id)
      .then(items => live && setBoqItems(items))
      .catch(error => live && toast.error(supplyError(error, "Could not load the project's BOQ items")));
    return () => { live = false; };
  }, [project, issue]);

  const update = (key: number, patch: Partial<Line>) => setLines(prev => prev.map(l => (l.key === key ? { ...l, ...patch } : l)));

  const filled = lines.filter(l => l.item);
  const duplicate = !issue && new Set(filled.map(l => l.item!._id)).size !== filled.length;
  const valid = !!store && !!project && filled.length > 0 && filled.every(l => isPositive(l.quantity)) && !duplicate;

  const post = async () => {
    if (!store || !project) return;
    const header = { store: store._id, project: project._id, date, issuedTo: issuedTo.trim() || undefined, remarks: remarks.trim() || undefined };
    setSaving(true);
    try {
      const doc = issue
        ? await supplyAPI.createIssue({
          ...header,
          lines: filled.map(l => ({
            item: l.item!._id, quantity: Number(l.quantity),
            boqItem: l.boqItem === NONE ? undefined : l.boqItem, activity: l.activity.trim() || undefined,
          })),
        })
        : await supplyAPI.createReturn({ ...header, lines: filled.map(l => ({ item: l.item!._id, quantity: Number(l.quantity) })) });
      toast.success(`${doc.issueNumber} posted`);
      onPosted(doc);
    } catch (error) {
      toast.error(supplyError(error, issue ? "Could not post the issue" : "Could not post the return"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{issue ? "Issue material to site work" : "Return material from site"}</DialogTitle>
          <DialogDescription>
            {issue
              ? "Stock leaves the store at its average cost and is charged to the project as material consumption."
              : "Unused material comes back into the store at the rate it was issued to this project, reversing the consumption."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Store</Label>
            <StorePicker value={store} onChange={setStore} />
          </div>
          <div className="space-y-1.5">
            <Label>Project</Label>
            <ProjectPicker value={project} onChange={setProject} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="issue-date">Date</Label>
            <Input id="issue-date" type="date" max={todayLocal()} value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="issue-to">{issue ? "Issued to" : "Returned by"}</Label>
            <Input id="issue-to" maxLength={120} value={issuedTo} onChange={e => setIssuedTo(e.target.value)} placeholder="Gang, subcontractor or person" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="issue-remarks">Remarks</Label>
            <Textarea id="issue-remarks" rows={1} maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Lines</Label>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => setLines(prev => [...prev, blankLine()])} disabled={lines.length >= 100}>
              <Plus className="h-4 w-4" /> Add line
            </Button>
          </div>
          {lines.map(line => (
            <div key={line.key} className={`grid items-start gap-2 rounded-md border p-2 ${issue ? "sm:grid-cols-[1fr_110px_1fr_1fr_auto]" : "sm:grid-cols-[1fr_130px_auto]"}`}>
              <div className="min-w-0 space-y-1">
                <ItemPicker value={line.item} onChange={item => update(line.key, { item })} />
                {issue && <StockHint storeId={store?._id} item={line.item} />}
              </div>
              <Input
                type="number" min={0} step="any" aria-label="Quantity" placeholder={`Qty${line.item ? ` (${line.item.unit})` : ""}`}
                value={line.quantity} onChange={e => update(line.key, { quantity: numberOrEmpty(e.target.value) })}
              />
              {issue && (
                <>
                  <Select value={line.boqItem} onValueChange={v => update(line.key, { boqItem: v })} disabled={!boqItems.length}>
                    <SelectTrigger aria-label="BOQ item">
                      <SelectValue placeholder={project ? (boqItems.length ? "BOQ item" : "No BOQ items") : "Choose a project"} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>No BOQ item</SelectItem>
                      {boqItems.map(b => (
                        <SelectItem key={b.boqItemId} value={b.boqItemId}>
                          {b.itemCode} · {b.description.slice(0, 60)}{boqItems.some(o => o.boqVersion !== b.boqVersion) ? ` (v${b.boqVersion})` : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Input placeholder="Activity" maxLength={200} aria-label="Activity" value={line.activity} onChange={e => update(line.key, { activity: e.target.value })} />
                </>
              )}
              <Button variant="ghost" size="icon" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(prev => prev.filter(l => l.key !== line.key))}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
          {duplicate && <p className="text-xs text-destructive">Each item may appear only once on a return.</p>}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={post} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {issue ? "Post issue" : "Post return"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
