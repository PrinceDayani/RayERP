"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  contractsAPI, contractsError, type ContractLookups, type Measurement, type MeasurementInput, type MeasurementScope
} from "@/lib/api/contractsAPI";
import { DimensionGrid, blankDimension, gridTotal, rowQuantity, type DimensionDraft } from "./DimensionGrid";
import { formatQty, refId, toDayInput, todayLocal } from "./format";

const MEASURABLE_BOQ = ["approved", "active"];
const MEASURABLE_WO = ["approved", "issued", "in-progress", "completed"];

const toDraft = (entry: Measurement): DimensionDraft[] =>
  entry.dimensions.length
    ? entry.dimensions.map(row => ({
        ...blankDimension(),
        description: row.description ?? "",
        nos: row.nos?.toString() ?? "",
        length: row.length?.toString() ?? "",
        breadth: row.breadth?.toString() ?? "",
        depth: row.depth?.toString() ?? "",
        deduct: !!row.deduct,
      }))
    : [blankDimension()];

/** Records or edits a measurement-book entry against a BOQ item (client) or a work-order item (subcontract). */
export function MeasurementDialog({
  open, projectId, lookups, entry, currentUserId, onClose, onSaved,
}: {
  open: boolean;
  projectId: string;
  lookups: ContractLookups;
  entry?: Measurement | null;
  currentUserId: string;
  onClose: () => void;
  onSaved: (entry: Measurement) => void;
}) {
  const boqs = useMemo(() => lookups.boqs.filter(b => MEASURABLE_BOQ.includes(b.status)), [lookups.boqs]);
  const workOrders = useMemo(() => lookups.workOrders.filter(w => MEASURABLE_WO.includes(w.status)), [lookups.workOrders]);

  const [scope, setScope] = useState<MeasurementScope>("client");
  const [boq, setBoq] = useState("");
  const [boqItemId, setBoqItemId] = useState("");
  const [workOrder, setWorkOrder] = useState("");
  const [woItemId, setWoItemId] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [location, setLocation] = useState("");
  const [description, setDescription] = useState("");
  const [remarks, setRemarks] = useState("");
  const [measuredBy, setMeasuredBy] = useState("");
  const [mode, setMode] = useState<"dimensions" | "direct">("dimensions");
  const [rows, setRows] = useState<DimensionDraft[]>([blankDimension()]);
  const [directQuantity, setDirectQuantity] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (entry) {
      setScope(entry.scope);
      setBoq(entry.boq ?? "");
      setBoqItemId(entry.boqItemId ?? "");
      setWorkOrder(refId(entry.workOrder));
      setWoItemId(entry.woItemId ?? "");
      setDate(toDayInput(entry.date));
      setLocation(entry.location ?? "");
      setDescription(entry.description ?? "");
      setRemarks(entry.remarks ?? "");
      setMeasuredBy(refId(entry.measuredBy) || currentUserId);
      setMode(entry.dimensions.length ? "dimensions" : "direct");
      setRows(toDraft(entry));
      setDirectQuantity(entry.directQuantity?.toString() ?? "");
    } else {
      setScope("client");
      setBoq(boqs.find(b => b.status === "active")?._id ?? boqs[0]?._id ?? "");
      setBoqItemId("");
      setWorkOrder("");
      setWoItemId("");
      setDate(todayLocal());
      setLocation("");
      setDescription("");
      setRemarks("");
      setMeasuredBy(currentUserId);
      setMode("dimensions");
      setRows([blankDimension()]);
      setDirectQuantity("");
    }
  }, [open, entry, boqs, currentUserId]);

  const selectedBoq = boqs.find(b => b._id === boq);
  const boqItem = selectedBoq?.items.find(i => i._id === boqItemId);
  const selectedWo = workOrders.find(w => w._id === workOrder);
  const woItem = selectedWo?.items.find(i => i._id === woItemId);
  const unit = scope === "client" ? boqItem?.unit : woItem?.unit;

  const quantity = mode === "dimensions" ? gridTotal(rows) : Number(directQuantity) || 0;
  const rowsValid = rows.every(row => rowQuantity(row) !== null || [row.nos, row.length, row.breadth, row.depth].every(v => v.trim() === ""));
  const targetChosen = scope === "client" ? !!boq && !!boqItemId : !!workOrder && !!woItemId;
  const canSave = targetChosen && !!date && quantity > 0 && (mode === "direct" || rowsValid) && !busy;

  const save = async () => {
    const input: MeasurementInput = {
      project: projectId,
      scope,
      date,
      location: location.trim() || undefined,
      description: description.trim() || undefined,
      remarks: remarks.trim() || undefined,
      measuredBy: measuredBy || undefined,
      ...(scope === "client" ? { boq, boqItemId } : { workOrder, woItemId }),
      ...(mode === "dimensions"
        ? {
            dimensions: rows
              .filter(row => rowQuantity(row) !== null)
              .map(row => ({
                description: row.description.trim() || undefined,
                nos: row.nos.trim() ? Number(row.nos) : undefined,
                length: row.length.trim() ? Number(row.length) : undefined,
                breadth: row.breadth.trim() ? Number(row.breadth) : undefined,
                depth: row.depth.trim() ? Number(row.depth) : undefined,
                deduct: row.deduct,
              })),
          }
        : { dimensions: [], directQuantity: Number(directQuantity) }),
    };
    setBusy(true);
    try {
      const saved = entry ? await contractsAPI.updateMeasurement(entry._id, input) : await contractsAPI.createMeasurement(input);
      toast.success(entry ? "Measurement updated" : `Measurement ${saved.mbNumber} recorded`);
      onSaved(saved);
    } catch (error) {
      toast.error(contractsError(error, "Could not save the measurement"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{entry ? `Edit ${entry.mbNumber}` : "Record measurement"}</DialogTitle>
          <DialogDescription>
            Client entries measure a BOQ item and, once verified, count as executed work. Subcontract entries measure a work-order item for the subcontractor&apos;s bill.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 md:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Measured for</Label>
            <Select value={scope} onValueChange={value => setScope(value as MeasurementScope)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="client">Client (BOQ item)</SelectItem>
                <SelectItem value="subcontract">Subcontractor (work order)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mb-date">Date</Label>
            <Input id="mb-date" type="date" max={todayLocal()} value={date} onChange={e => setDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Measured by</Label>
            <Select value={measuredBy} onValueChange={setMeasuredBy}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {!lookups.people.some(p => p._id === currentUserId) && currentUserId && <SelectItem value={currentUserId}>Me</SelectItem>}
                {lookups.people.map(person => <SelectItem key={person._id} value={person._id}>{person.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {scope === "client" ? (
            <>
              <div className="space-y-1.5">
                <Label>BOQ</Label>
                <Select value={boq} onValueChange={value => { setBoq(value); setBoqItemId(""); }}>
                  <SelectTrigger><SelectValue placeholder={boqs.length ? "Select BOQ" : "No approved BOQ"} /></SelectTrigger>
                  <SelectContent>
                    {boqs.map(b => <SelectItem key={b._id} value={b._id}>Version {b.version} ({b.status})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label>BOQ item</Label>
                <Select value={boqItemId} onValueChange={setBoqItemId} disabled={!selectedBoq}>
                  <SelectTrigger><SelectValue placeholder="Select item" /></SelectTrigger>
                  <SelectContent>
                    {(selectedBoq?.items || []).map(item => (
                      <SelectItem key={item._id} value={item._id}>{item.itemCode} — {item.description} ({item.unit})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {boqItem && (
                  <p className="text-xs text-muted-foreground">
                    BOQ quantity {formatQty(boqItem.plannedQuantity)} {boqItem.unit} · executed so far {formatQty(boqItem.actualQuantity)} {boqItem.unit}
                  </p>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label>Work order</Label>
                <Select value={workOrder} onValueChange={value => { setWorkOrder(value); setWoItemId(""); }}>
                  <SelectTrigger><SelectValue placeholder={workOrders.length ? "Select work order" : "No open work order"} /></SelectTrigger>
                  <SelectContent>
                    {workOrders.map(w => <SelectItem key={w._id} value={w._id}>{w.woNumber} — {w.subcontractorName}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label>Work-order item</Label>
                <Select value={woItemId} onValueChange={setWoItemId} disabled={!selectedWo}>
                  <SelectTrigger><SelectValue placeholder={selectedWo && !selectedWo.items.length ? "This work order has no items" : "Select item"} /></SelectTrigger>
                  <SelectContent>
                    {(selectedWo?.items || []).map(item => (
                      <SelectItem key={item._id} value={item._id}>{item.description} ({item.unit})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {woItem && <p className="text-xs text-muted-foreground">Work-order quantity {formatQty(woItem.quantity)} {woItem.unit}</p>}
              </div>
            </>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="mb-location">Location / chainage</Label>
            <Input id="mb-location" maxLength={200} value={location} onChange={e => setLocation(e.target.value)} />
          </div>
          <div className="space-y-1.5 md:col-span-2">
            <Label htmlFor="mb-description">Description of work</Label>
            <Input id="mb-description" maxLength={1000} value={description} onChange={e => setDescription(e.target.value)} />
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Quantity</Label>
            <Select value={mode} onValueChange={value => setMode(value as "dimensions" | "direct")}>
              <SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="dimensions">From dimensions</SelectItem>
                <SelectItem value="direct">Enter quantity directly</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {mode === "dimensions" ? (
            <DimensionGrid rows={rows} unit={unit} onChange={setRows} />
          ) : (
            <div className="flex items-center gap-2">
              <Input type="number" min="0" step="any" className="w-48 text-right" value={directQuantity} onChange={e => setDirectQuantity(e.target.value)} aria-label="Quantity" />
              <span className="text-sm text-muted-foreground">{unit}</span>
            </div>
          )}
          {mode === "dimensions" && !rowsValid && <p className="text-xs text-rose-600 dark:text-rose-400">Each factor must be a number above 0.</p>}
          {quantity <= 0 && <p className="text-xs text-muted-foreground">The total quantity must be above 0.</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mb-remarks">Remarks</Label>
          <Textarea id="mb-remarks" rows={2} maxLength={1000} value={remarks} onChange={e => setRemarks(e.target.value)} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={!canSave} className="gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {entry ? "Save changes" : "Save as draft"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
