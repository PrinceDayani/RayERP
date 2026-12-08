"use client";

import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, EmptyState, LoadingRows, Panel, Td, Th, Tr } from "@/components/projects/ui/primitives";
import {
  LABOUR_TRADES, contractsAPI, type LabourEntry, type LabourSummary, type LabourTrade, type LookupWorkOrder
} from "@/lib/api/contractsAPI";
import { Pager } from "./Pager";
import { TRADE_LABELS, currentMonth, formatDate, formatQty, refId, refName, todayLocal } from "./format";
import { emptyPage, useAction, useLoad } from "./useContracts";

interface RowDraft { trade: LabourTrade; count: string; hours: string; remarks: string }

const blankRows = (): RowDraft[] => LABOUR_TRADES.filter(t => t !== "other").map(trade => ({ trade, count: "", hours: "8", remarks: "" }));

/** Daily contract-labour headcount per subcontractor on a project, and the monthly man-day summary. */
export function LabourPanel({ projectId, workOrders, canRecord }: { projectId: string; workOrders: LookupWorkOrder[]; canRecord: boolean }) {
  const subcontractors = useMemo(() => {
    const map = new Map<string, string>();
    workOrders.forEach(w => map.set(w.subcontractor, w.subcontractorName));
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [workOrders]);

  const [month, setMonth] = useState(currentMonth());
  const [subcontractor, setSubcontractor] = useState("all");
  const [page, setPage] = useState(1);
  const listParams = { project: projectId, month, subcontractor, page };
  const entries = useLoad(() => contractsAPI.listLabour(listParams), JSON.stringify(listParams), "Could not load labour entries", emptyPage<LabourEntry>());
  const summaryKey = JSON.stringify({ projectId, month, subcontractor });
  const summary = useLoad(
    () => contractsAPI.labourSummary({ project: projectId, month, subcontractor: subcontractor === "all" ? undefined : subcontractor }),
    summaryKey, "Could not load the labour summary", { month, subcontractors: [] } as LabourSummary
  );
  const { busy, run } = useAction();

  const [editing, setEditing] = useState<LabourEntry | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ subcontractor: "", workOrder: "", date: todayLocal(), remarks: "", rows: blankRows() });

  useEffect(() => {
    if (!open) return;
    if (editing) {
      const rows = blankRows().map(row => {
        const saved = editing.rows.find(r => r.trade === row.trade);
        return saved ? { trade: row.trade, count: String(saved.count), hours: String(saved.hours), remarks: saved.remarks ?? "" } : row;
      });
      editing.rows.filter(r => r.trade === "other").forEach(r => rows.push({ trade: "other", count: String(r.count), hours: String(r.hours), remarks: r.remarks ?? "" }));
      setForm({ subcontractor: refId(editing.subcontractor), workOrder: refId(editing.workOrder), date: editing.date, remarks: editing.remarks ?? "", rows });
    } else {
      setForm({ subcontractor: subcontractor !== "all" ? subcontractor : subcontractors[0]?.id ?? "", workOrder: "", date: todayLocal(), remarks: "", rows: blankRows() });
    }
  }, [open, editing, subcontractor, subcontractors]);

  const reload = () => { entries.reload(); summary.reload(); };
  const close = () => { setOpen(false); setEditing(null); };
  const rowsPayload = form.rows
    .filter(row => Number(row.count) > 0)
    .map(row => ({ trade: row.trade, count: Math.round(Number(row.count)), hours: Number(row.hours) || 0, remarks: row.remarks.trim() || undefined }));
  const theirWorkOrders = workOrders.filter(w => w.subcontractor === form.subcontractor);

  const save = () => run(
    () => editing
      ? contractsAPI.updateLabour(editing._id, { rows: rowsPayload, remarks: form.remarks.trim(), workOrder: form.workOrder })
      : contractsAPI.createLabour({ project: projectId, subcontractor: form.subcontractor, workOrder: form.workOrder || undefined, date: form.date, rows: rowsPayload, remarks: form.remarks.trim() || undefined }),
    "Labour headcount saved",
    "Could not save the labour headcount"
  ).then(ok => { if (ok) { close(); reload(); } });

  const updateRow = (index: number, patch: Partial<RowDraft>) =>
    setForm(f => ({ ...f, rows: f.rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) }));

  return (
    <div className="space-y-4">
      <Panel
        title="Daily headcount"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Input type="month" className="h-8 w-40" value={month} max={currentMonth()} onChange={e => { setMonth(e.target.value || currentMonth()); setPage(1); }} aria-label="Month" />
            <Select value={subcontractor} onValueChange={value => { setSubcontractor(value); setPage(1); }}>
              <SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All subcontractors</SelectItem>
                {subcontractors.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {canRecord && (
              <Button size="sm" className="gap-1" disabled={!subcontractors.length} onClick={() => { setEditing(null); setOpen(true); }}>
                <Plus className="h-4 w-4" /> Record day
              </Button>
            )}
          </div>
        }
      >
        {!entries.data ? <LoadingRows /> : entries.data.items.length === 0 ? (
          <EmptyState icon={<Users className="h-10 w-10" />} title="No labour recorded this month"
            description={subcontractors.length ? "Record each subcontractor's headcount by trade, day by day." : "Labour is recorded against subcontractors with an approved work order."} />
        ) : (
          <>
            <DataTable>
              <thead><tr><Th>Date</Th><Th>Subcontractor</Th><Th>Trades</Th><Th align="right">Heads</Th><Th align="right">Man-hours</Th><Th>Recorded by</Th><Th /></tr></thead>
              <tbody>
                {entries.data.items.map(entry => (
                  <Tr key={entry._id}>
                    <Td>{formatDate(entry.date)}</Td>
                    <Td>{refName(entry.subcontractor) || "—"}{entry.workOrder && typeof entry.workOrder === "object" ? <span className="block text-xs text-muted-foreground">{entry.workOrder.woNumber}</span> : null}</Td>
                    <Td className="text-xs">{entry.rows.map(r => `${TRADE_LABELS[r.trade]} ${r.count}`).join(", ")}</Td>
                    <Td align="right">{entry.rows.reduce((s, r) => s + r.count, 0)}</Td>
                    <Td align="right">{formatQty(entry.rows.reduce((s, r) => s + r.count * r.hours, 0), 1)}</Td>
                    <Td>{refName(entry.recordedBy) || "—"}</Td>
                    <Td align="right">
                      {canRecord && (
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="sm" aria-label="Edit" onClick={() => { setEditing(entry); setOpen(true); }}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="sm" aria-label="Delete" disabled={busy}
                            onClick={() => run(() => contractsAPI.deleteLabour(entry._id), "Entry deleted", "Could not delete the entry").then(ok => ok && reload())}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </DataTable>
            <Pager page={entries.data.pagination.page} pages={entries.data.pagination.pages} total={entries.data.pagination.total} onPage={setPage} />
          </>
        )}
      </Panel>

      <Panel title="Monthly summary" description="Man-days are heads summed over days; man-hours are heads × hours.">
        {!summary.data ? <LoadingRows rows={2} /> : summary.data.subcontractors.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing recorded for this month.</p>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <Th>Subcontractor</Th><Th align="right">Days</Th>
                {LABOUR_TRADES.map(trade => <Th key={trade} align="right">{TRADE_LABELS[trade]}</Th>)}
                <Th align="right">Man-days</Th><Th align="right">Man-hours</Th>
              </tr>
            </thead>
            <tbody>
              {summary.data.subcontractors.map(row => (
                <Tr key={row.subcontractor._id}>
                  <Td>{row.subcontractor.name}</Td>
                  <Td align="right">{row.days}</Td>
                  {LABOUR_TRADES.map(trade => <Td key={trade} align="right">{row.trades.find(t => t.trade === trade)?.manDays ?? "—"}</Td>)}
                  <Td align="right" className="font-medium">{row.manDays}</Td>
                  <Td align="right">{formatQty(row.manHours, 1)}</Td>
                </Tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Panel>

      <Dialog open={open} onOpenChange={value => !value && close()}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit labour headcount" : "Record labour headcount"}</DialogTitle>
            <DialogDescription>Heads present by trade for one subcontractor on one day, and the hours each worked.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Subcontractor</Label>
              <Select value={form.subcontractor} disabled={!!editing} onValueChange={value => setForm(f => ({ ...f, subcontractor: value, workOrder: "" }))}>
                <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
                <SelectContent>{subcontractors.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="labour-date">Date</Label>
              <Input id="labour-date" type="date" disabled={!!editing} max={todayLocal()} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Work order (optional)</Label>
              <Select value={form.workOrder || "none"} onValueChange={value => setForm(f => ({ ...f, workOrder: value === "none" ? "" : value }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not tied to one work order</SelectItem>
                  {theirWorkOrders.map(w => <SelectItem key={w._id} value={w._id}>{w.woNumber} — {w.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <table className="w-full text-sm">
            <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <tr><th className="py-1 text-left">Trade</th><th className="w-24 py-1 text-right">Heads</th><th className="w-24 py-1 text-right">Hours each</th><th className="py-1 pl-2 text-left">Remarks</th></tr>
            </thead>
            <tbody>
              {form.rows.map((row, index) => (
                <tr key={`${row.trade}-${index}`}>
                  <td className="py-1">{TRADE_LABELS[row.trade]}</td>
                  <td className="py-1"><Input type="number" min="0" step="1" className="h-8 text-right" value={row.count} aria-label={`${TRADE_LABELS[row.trade]} heads`} onChange={e => updateRow(index, { count: e.target.value })} /></td>
                  <td className="py-1 pl-1"><Input type="number" min="0" max="24" step="0.5" className="h-8 text-right" value={row.hours} aria-label={`${TRADE_LABELS[row.trade]} hours`} onChange={e => updateRow(index, { hours: e.target.value })} /></td>
                  <td className="py-1 pl-2"><Input className="h-8" maxLength={200} value={row.remarks} aria-label={`${TRADE_LABELS[row.trade]} remarks`} onChange={e => updateRow(index, { remarks: e.target.value })} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button type="button" variant="outline" size="sm" className="w-fit gap-1" disabled={form.rows.length >= 20}
            onClick={() => setForm(f => ({ ...f, rows: [...f.rows, { trade: "other", count: "", hours: "8", remarks: "" }] }))}>
            <Plus className="h-4 w-4" /> Add other trade
          </Button>
          <div className="space-y-1">
            <Label htmlFor="labour-remarks">Remarks</Label>
            <Input id="labour-remarks" maxLength={500} value={form.remarks} onChange={e => setForm(f => ({ ...f, remarks: e.target.value }))} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>Cancel</Button>
            <Button onClick={save} disabled={busy || !form.subcontractor || !form.date || rowsPayload.length === 0}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
