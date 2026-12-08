"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, Loader2, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  errorMessage, formatDateTime, formatINR, MONTH_NAMES, PAY_RUN_STATUSES, payrollAPI, periodLabel, scopeLabel,
  type Pagination, type PayRun, type PayRunStatus, type ScopeType
} from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView, usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";
import { StatusBadge } from "@/components/hr/payroll/StatusBadge";
import { Pager } from "@/components/hr/payroll/ActionDialogs";
import { PAYROLL_BASE } from "@/components/hr/payroll/PayrollNav";

const ALL = "all";

interface Draft { year: number; month: number; scopeType: ScopeType; scopeValue: string; remarks: string }

function NewRunDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const now = new Date();
  const [draft, setDraft] = useState<Draft>({ year: now.getFullYear(), month: now.getMonth() + 1, scopeType: "all", scopeValue: "", remarks: "" });
  const [options, setOptions] = useState<{ departments: string[]; locations: string[] } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || options) return;
    payrollAPI.scopeOptions()
      .then(setOptions)
      .catch(error => toast.error(errorMessage(error, "Could not load departments and locations")));
  }, [open, options]);

  const choices = draft.scopeType === "department" ? options?.departments : draft.scopeType === "location" ? options?.locations : [];
  const years = [now.getFullYear() - 1, now.getFullYear()];

  const create = async () => {
    setSaving(true);
    try {
      const run = await payrollAPI.createRun({
        year: draft.year,
        month: draft.month,
        scope: { type: draft.scopeType, value: draft.scopeType === "all" ? undefined : draft.scopeValue },
        remarks: draft.remarks.trim() || undefined,
      });
      toast.success(`Pay run ${run.number} created`);
      router.push(`${PAYROLL_BASE}/runs/${run._id}`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not create the pay run"));
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && !saving && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New pay run</DialogTitle>
          <DialogDescription>One run per month per scope. Employees already paid in another run of the month are skipped.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Month</Label>
            <Select value={String(draft.month)} onValueChange={v => setDraft({ ...draft, month: Number(v) })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {MONTH_NAMES.map((name, i) => <SelectItem key={name} value={String(i + 1)}>{name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Year</Label>
            <Select value={String(draft.year)} onValueChange={v => setDraft({ ...draft, year: Number(v) })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Employees</Label>
            <Select value={draft.scopeType} onValueChange={v => setDraft({ ...draft, scopeType: v as ScopeType, scopeValue: "" })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All active employees</SelectItem>
                <SelectItem value="department">One department</SelectItem>
                <SelectItem value="location">One location</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {draft.scopeType !== "all" && (
            <div className="space-y-1.5">
              <Label className="capitalize">{draft.scopeType}</Label>
              <Select value={draft.scopeValue} onValueChange={v => setDraft({ ...draft, scopeValue: v })}>
                <SelectTrigger><SelectValue placeholder={options ? "Choose" : "Loading…"} /></SelectTrigger>
                <SelectContent>
                  {(choices || []).map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="run-remarks">Remarks</Label>
            <Input id="run-remarks" maxLength={300} value={draft.remarks} onChange={e => setDraft({ ...draft, remarks: e.target.value })} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={create} disabled={saving || (draft.scopeType !== "all" && !draft.scopeValue)} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PayRunsList() {
  const { canRun } = usePayrollAccess();
  const [year, setYear] = useState<string>(ALL);
  const [status, setStatus] = useState<string>(ALL);
  const [page, setPage] = useState(1);
  const [runs, setRuns] = useState<PayRun[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [ptConfigured, setPtConfigured] = useState(true);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setRuns(null);
    try {
      const result = await payrollAPI.listRuns({
        year: year === ALL ? undefined : Number(year),
        status: status === ALL ? undefined : (status as PayRunStatus),
        page,
      });
      setRuns(result.data);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load pay runs"));
      setRuns([]);
    }
  }, [year, status, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    payrollAPI.getSettings()
      .then(s => setPtConfigured(s.ptConfigured))
      .catch(error => toast.error(errorMessage(error, "Could not load payroll settings")));
  }, []);

  const thisYear = new Date().getFullYear();

  return (
    <div className="space-y-4">
      {!ptConfigured && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          PT not configured: Professional Tax is computed as 0 until slabs are entered in{" "}
          <Link href={`${PAYROLL_BASE}/settings`} className="font-medium underline">Settings</Link>.
        </div>
      )}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base">Pay runs</CardTitle>
              <CardDescription>Draft, compute, approve, post to the ledger and record the bank payment.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={year} onValueChange={v => { setYear(v); setPage(1); }}>
                <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All years</SelectItem>
                  {[thisYear, thisYear - 1, thisYear - 2].map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={status} onValueChange={v => { setStatus(v); setPage(1); }}>
                <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All statuses</SelectItem>
                  {PAY_RUN_STATUSES.map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
                </SelectContent>
              </Select>
              {canRun && (
                <Button size="sm" className="gap-1.5" onClick={() => setCreating(true)}>
                  <Plus className="h-4 w-4" /> New pay run
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {!runs ? (
            <Skeleton className="h-48 w-full" />
          ) : runs.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No pay runs yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Run</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead>Scope</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Employees</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">Net pay</TableHead>
                    <TableHead>Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runs.map(r => (
                    <TableRow key={r._id}>
                      <TableCell>
                        <Link href={`${PAYROLL_BASE}/runs/${r._id}`} className="font-medium text-[#970E2C] hover:underline dark:text-[#ef6b88]">
                          {r.number}
                        </Link>
                      </TableCell>
                      <TableCell>{periodLabel(r.year, r.month)}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{scopeLabel(r.scope)}</TableCell>
                      <TableCell><StatusBadge status={r.status} /></TableCell>
                      <TableCell className="text-right tabular-nums">{r.totals.employees}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(r.totals.gross)}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(r.totals.net)}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {formatDateTime(r.createdAt)}{r.createdBy ? ` · ${r.createdBy.name}` : ""}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <Pager pagination={pagination} onPage={setPage} />
        </CardContent>
      </Card>
      <NewRunDialog open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}

export default function PayRunsPage() {
  return (
    <RequirePayrollView>
      <PayRunsList />
    </RequirePayrollView>
  );
}
