"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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
  errorMessage, formatDay, formatINR, payrollAPI, SETTLEMENT_STATUSES,
  type Pagination, type Settlement, type SettlementStatus
} from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView, usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";
import { StatusBadge } from "@/components/hr/payroll/StatusBadge";
import { Pager } from "@/components/hr/payroll/ActionDialogs";
import { PAYROLL_BASE } from "@/components/hr/payroll/PayrollNav";

const ALL = "all";

function SettlementsList() {
  const { canRun } = usePayrollAccess();
  const [status, setStatus] = useState(ALL);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Settlement[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const term = useDebounce(search.trim(), 300);

  const load = useCallback(async () => {
    setRows(null);
    try {
      const result = await payrollAPI.listSettlements({
        status: status === ALL ? undefined : (status as SettlementStatus),
        search: term || undefined,
        page,
      });
      setRows(result.data);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load settlements"));
      setRows([]);
    }
  }, [status, term, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status, term]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Full and final settlements</CardTitle>
            <CardDescription>Final dues of leaving employees: pending salary, leave encashment, gratuity, notice and advance recovery.</CardDescription>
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
                {SETTLEMENT_STATUSES.map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
              </SelectContent>
            </Select>
            {canRun && (
              <Button size="sm" className="gap-1.5" asChild>
                <Link href={`${PAYROLL_BASE}/settlements/new`}><Plus className="h-4 w-4" /> New settlement</Link>
              </Button>
            )}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-48 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">No settlements.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Last working day</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Dues</TableHead>
                  <TableHead className="text-right">Recoveries</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(s => (
                  <TableRow key={s._id}>
                    <TableCell>
                      <Link href={`${PAYROLL_BASE}/settlements/${s._id}`} className="font-medium text-[#970E2C] hover:underline dark:text-[#ef6b88]">
                        {s.number}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <p>{s.employeeSnapshot.name}</p>
                      <p className="text-xs text-muted-foreground">{s.employeeSnapshot.employeeId}{s.employeeSnapshot.department ? ` · ${s.employeeSnapshot.department}` : ""}</p>
                    </TableCell>
                    <TableCell className="text-sm">{formatDay(s.lastWorkingDay)}</TableCell>
                    <TableCell className="text-sm">{s.service.years}y {s.service.months}m {s.service.days}d</TableCell>
                    <TableCell><StatusBadge status={s.status} /></TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(s.statement.totalEarnings)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(s.statement.totalDeductions)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatINR(s.statement.netPayable)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>
    </Card>
  );
}

export default function SettlementsPage() {
  return (
    <RequirePayrollView>
      <SettlementsList />
    </RequirePayrollView>
  );
}
