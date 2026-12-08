"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Plus, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDebounce } from "@/hooks/useDebounce";
import {
  ADVANCE_STATUSES, employeeName, errorMessage, formatDay, formatINR, payrollAPI, periodLabel,
  type AdvanceStatus, type Pagination, type SalaryAdvance
} from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView, usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";
import { StatusBadge } from "@/components/hr/payroll/StatusBadge";
import { Pager } from "@/components/hr/payroll/ActionDialogs";
import {
  AdvanceDetailDialog, AdvanceFormDialog, advanceToDraft, newAdvanceDraft, type AdvanceDraft
} from "@/components/hr/payroll/AdvanceDialogs";

const ALL = "all";

function AdvancesList() {
  const { canRun } = usePayrollAccess();
  const [status, setStatus] = useState(ALL);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [advances, setAdvances] = useState<SalaryAdvance[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [draft, setDraft] = useState<AdvanceDraft | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const term = useDebounce(search.trim(), 300);

  const load = useCallback(async () => {
    setAdvances(null);
    try {
      const result = await payrollAPI.listAdvances({
        status: status === ALL ? undefined : (status as AdvanceStatus),
        search: term || undefined,
        page,
      });
      setAdvances(result.data);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load advances"));
      setAdvances([]);
    }
  }, [status, term, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status, term]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Advances and loans</CardTitle>
            <CardDescription>Recorded, disbursed from the bank, then recovered in instalments through pay runs.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="w-56 pl-8" placeholder="Number, name or employee ID" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {ADVANCE_STATUSES.map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
              </SelectContent>
            </Select>
            {canRun && (
              <Button size="sm" className="gap-1.5" onClick={() => setDraft(newAdvanceDraft())}>
                <Plus className="h-4 w-4" /> New advance
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!advances ? (
          <Skeleton className="h-48 w-full" />
        ) : advances.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">No advances.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Instalment</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead>Recovery from</TableHead>
                  <TableHead>Disbursed</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {advances.map(a => (
                  <TableRow key={a._id} className="cursor-pointer" onClick={() => setOpenId(a._id)}>
                    <TableCell className="font-medium">{a.number}</TableCell>
                    <TableCell>
                      <p>{employeeName(a.employee)}</p>
                      <p className="text-xs text-muted-foreground">{a.employee?.employeeId}</p>
                    </TableCell>
                    <TableCell className="capitalize">{a.type}</TableCell>
                    <TableCell><StatusBadge status={a.status} /></TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(a.amount)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(a.instalmentAmount)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(a.balance)}</TableCell>
                    <TableCell className="text-sm">{periodLabel(a.recoveryStartYear, a.recoveryStartMonth)}</TableCell>
                    <TableCell className="text-sm">{formatDay(a.disbursementDate)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>

      <AdvanceFormDialog
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={() => { setDraft(null); load(); }}
      />
      <AdvanceDetailDialog
        advanceId={openId}
        onClose={() => setOpenId(null)}
        onChanged={load}
        onEdit={a => { setOpenId(null); setDraft(advanceToDraft(a)); }}
      />
    </Card>
  );
}

export default function AdvancesPage() {
  return (
    <RequirePayrollView>
      <AdvancesList />
    </RequirePayrollView>
  );
}
