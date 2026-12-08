"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Loader2, RotateCcw, Save, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useDebounce } from "@/hooks/useDebounce";
import {
  errorMessage, formatINR, payrollAPI,
  type InputLine, type Pagination, type PayRun, type Payslip, type PayslipInputs
} from "@/lib/api/hr/payrollAPI";
import { Pager } from "./ActionDialogs";

// Text kept as typed until saved, so a half-entered number does not snap back.
interface EditRow { overtime: string; arrears: string; otherEarnings: string; otherDeductions: string; lopOverride: string; note: string }

const AMOUNT_FIELDS = ["overtime", "arrears", "otherEarnings", "otherDeductions"] as const;
const BATCH = 200;

const toRow = (i: PayslipInputs): EditRow => ({
  overtime: i.overtime ? String(i.overtime) : "",
  arrears: i.arrears ? String(i.arrears) : "",
  otherEarnings: i.otherEarnings ? String(i.otherEarnings) : "",
  otherDeductions: i.otherDeductions ? String(i.otherDeductions) : "",
  lopOverride: i.lopOverride === null || i.lopOverride === undefined ? "" : String(i.lopOverride),
  note: i.note || "",
});

const toInputs = (r: EditRow): PayslipInputs => ({
  overtime: Number(r.overtime) || 0,
  arrears: Number(r.arrears) || 0,
  otherEarnings: Number(r.otherEarnings) || 0,
  otherDeductions: Number(r.otherDeductions) || 0,
  lopOverride: r.lopOverride.trim() === "" ? null : Number(r.lopOverride),
  note: r.note.trim() || undefined,
});

/** Returns the first problem in a row, or null. */
const rowProblem = (r: EditRow): string | null => {
  for (const f of AMOUNT_FIELDS) {
    const v = r[f].trim();
    if (v && (!Number.isFinite(Number(v)) || Number(v) < 0)) return "Amounts must be 0 or more";
  }
  const lop = r.lopOverride.trim();
  if (lop && (!Number.isFinite(Number(lop)) || Number(lop) < 0 || Number(lop) > 31 || Number(lop) * 2 !== Math.round(Number(lop) * 2))) {
    return "LOP days must be 0 to 31 in half days";
  }
  return null;
};

/**
 * The run's payslips. While the run is computed, preparers enter overtime, arrears, other earnings
 * and deductions, and an LOP override; saving recalculates the lines and the run totals.
 */
export function RunInputsGrid({ run, editable, refreshKey, onSaved, onDirtyChange, onOpen }: {
  run: PayRun;
  editable: boolean;
  refreshKey: number;
  onSaved: (run: PayRun) => void;
  onDirtyChange: (dirty: boolean) => void;
  onOpen: (payslipId: string) => void;
}) {
  const [slips, setSlips] = useState<Payslip[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [flagged, setFlagged] = useState(false);
  const [edits, setEdits] = useState<Record<string, EditRow>>({});
  const [saving, setSaving] = useState(false);
  const term = useDebounce(search.trim(), 300);

  const load = useCallback(async () => {
    setSlips(null);
    try {
      const result = await payrollAPI.listRunPayslips(run._id, { search: term || undefined, flagged, page, limit: 50 });
      setSlips(result.data);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load payslips"));
      setSlips([]);
    }
  }, [run._id, term, flagged, page]);

  useEffect(() => { load(); }, [load, refreshKey]);
  useEffect(() => { setPage(1); }, [term, flagged]);

  const dirtyIds = Object.keys(edits);
  useEffect(() => { onDirtyChange(dirtyIds.length > 0); }, [dirtyIds.length, onDirtyChange]);

  const rowFor = (slip: Payslip): EditRow => edits[slip._id] || toRow(slip.inputs || { overtime: 0, arrears: 0, otherEarnings: 0, otherDeductions: 0 });
  const change = (slip: Payslip, field: keyof EditRow, value: string) =>
    setEdits(prev => ({ ...prev, [slip._id]: { ...rowFor(slip), [field]: value } }));

  const problems = useMemo(
    () => Object.entries(edits).map(([id, r]) => ({ id, problem: rowProblem(r) })).filter(p => p.problem),
    [edits]
  );

  const save = async () => {
    if (problems.length) {
      toast.error(problems[0].problem!);
      return;
    }
    setSaving(true);
    try {
      const lines: InputLine[] = Object.entries(edits).map(([payslip, r]) => ({ payslip, ...toInputs(r) }));
      let updated: PayRun | null = null;
      for (let i = 0; i < lines.length; i += BATCH) updated = await payrollAPI.updateRunInputs(run._id, lines.slice(i, i + BATCH));
      setEdits({});
      if (updated) onSaved(updated);
      toast.success(`${lines.length} line(s) recalculated`);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the inputs"));
    } finally {
      setSaving(false);
    }
  };

  const cell = (slip: Payslip, field: keyof EditRow, width = "w-24", placeholder = "0") => (
    <Input
      className={`h-8 ${width} text-right tabular-nums`}
      inputMode="decimal"
      placeholder={placeholder}
      value={rowFor(slip)[field]}
      onChange={e => change(slip, field, e.target.value)}
      onClick={e => e.stopPropagation()}
      aria-label={`${field} for ${slip.employeeSnapshot.name}`}
    />
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="w-64 pl-8" placeholder="Search name or employee ID" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
          <div className="flex items-center gap-2">
            <Switch id="flagged-only" checked={flagged} onCheckedChange={setFlagged} />
            <Label htmlFor="flagged-only" className="text-sm">Only lines with notes</Label>
          </div>
        </div>
        {editable && (
          <div className="flex items-center gap-2">
            {dirtyIds.length > 0 && <span className="text-xs text-muted-foreground">{dirtyIds.length} unsaved line(s)</span>}
            <Button variant="outline" size="sm" className="gap-1.5" disabled={!dirtyIds.length || saving} onClick={() => setEdits({})}>
              <RotateCcw className="h-4 w-4" /> Discard
            </Button>
            <Button size="sm" className="gap-1.5" disabled={!dirtyIds.length || saving} onClick={save}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save inputs
            </Button>
          </div>
        )}
      </div>

      {!slips ? (
        <Skeleton className="h-64 w-full" />
      ) : slips.length === 0 ? (
        <p className="py-6 text-sm text-muted-foreground">
          {run.status === "draft" ? "Compute the run to build its payslips." : "No payslips match."}
        </p>
      ) : (
        <TooltipProvider>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-48">Employee</TableHead>
                  <TableHead className="text-right">Paid days</TableHead>
                  <TableHead className="text-right">LOP</TableHead>
                  {editable && <TableHead className="text-right">LOP override</TableHead>}
                  <TableHead className="text-right">Overtime</TableHead>
                  <TableHead className="text-right">Arrears</TableHead>
                  <TableHead className="text-right">Other earn.</TableHead>
                  <TableHead className="text-right">Other ded.</TableHead>
                  {editable && <TableHead>Note</TableHead>}
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">PF</TableHead>
                  <TableHead className="text-right">ESI</TableHead>
                  <TableHead className="text-right">PT</TableHead>
                  <TableHead className="text-right">TDS</TableHead>
                  <TableHead className="text-right">Advance</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {slips.map(s => {
                  const dirty = !!edits[s._id];
                  return (
                    <TableRow key={s._id} className={`cursor-pointer ${dirty ? "bg-amber-50/60 dark:bg-amber-950/20" : ""}`} onClick={() => onOpen(s._id)}>
                      <TableCell>
                        <div className="flex items-center gap-1.5">
                          <div className="min-w-0">
                            <p className="truncate font-medium">{s.employeeSnapshot.name}</p>
                            <p className="truncate text-xs text-muted-foreground">{s.employeeSnapshot.employeeId}{s.employeeSnapshot.department ? ` · ${s.employeeSnapshot.department}` : ""}</p>
                          </div>
                          {s.notes?.length > 0 && (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                              </TooltipTrigger>
                              <TooltipContent><ul className="text-xs">{s.notes.map(n => <li key={n}>{n}</li>)}</ul></TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{s.days.payableDays}/{s.days.calendarDays}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.days.lopDays}</TableCell>
                      {editable ? (
                        <>
                          <TableCell className="text-right">{cell(s, "lopOverride", "w-20", String(s.days.computedLopDays))}</TableCell>
                          <TableCell className="text-right">{cell(s, "overtime")}</TableCell>
                          <TableCell className="text-right">{cell(s, "arrears")}</TableCell>
                          <TableCell className="text-right">{cell(s, "otherEarnings")}</TableCell>
                          <TableCell className="text-right">{cell(s, "otherDeductions")}</TableCell>
                          <TableCell>
                            <Input
                              className="h-8 w-40"
                              maxLength={200}
                              value={rowFor(s).note}
                              onChange={e => change(s, "note", e.target.value)}
                              onClick={e => e.stopPropagation()}
                              aria-label={`Note for ${s.employeeSnapshot.name}`}
                            />
                          </TableCell>
                        </>
                      ) : (
                        <>
                          <TableCell className="text-right tabular-nums">{formatINR(s.earnings.overtime)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatINR(s.earnings.arrears)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatINR(s.earnings.otherEarnings)}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatINR(s.deductions.other)}</TableCell>
                        </>
                      )}
                      <TableCell className="text-right tabular-nums">{formatINR(s.grossEarnings)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.deductions.pf)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.deductions.esi)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.deductions.pt)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.deductions.tds)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s.deductions.advance)}</TableCell>
                      <TableCell className={`text-right font-semibold tabular-nums ${s.netPay < 0 ? "text-destructive" : ""}`}>{formatINR(s.netPay)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </TooltipProvider>
      )}
      {editable && <p className="text-xs text-muted-foreground">Figures update when inputs are saved. LOP override replaces the computed LOP days (blank keeps them).</p>}
      <Pager pagination={pagination} onPage={setPage} />
    </div>
  );
}
