"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDebounce } from "@/hooks/useDebounce";
import {
  errorMessage, formatINR, MONTH_NAMES, payrollAPI, periodLabel,
  type Pagination, type PayslipStatus, type PayslipSummary
} from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView } from "@/components/hr/payroll/PayrollAccess";
import { StatusBadge } from "@/components/hr/payroll/StatusBadge";
import { Pager } from "@/components/hr/payroll/ActionDialogs";
import { PayslipDialog } from "@/components/hr/payroll/PayslipView";

const ALL = "all";
const STATUSES: PayslipStatus[] = ["computed", "approved", "posted", "paid"];

function PayslipRegister() {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(String(thisYear));
  const [month, setMonth] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [slips, setSlips] = useState<PayslipSummary[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [openSlip, setOpenSlip] = useState<string | null>(null);
  const term = useDebounce(search.trim(), 300);

  const load = useCallback(async () => {
    setSlips(null);
    try {
      const result = await payrollAPI.listPayslips({
        year: year === ALL ? undefined : Number(year),
        month: month === ALL ? undefined : Number(month),
        status: status === ALL ? undefined : (status as PayslipStatus),
        search: term || undefined,
        page,
      });
      setSlips(result.data);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load payslips"));
      setSlips([]);
    }
  }, [year, month, status, term, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [year, month, status, term]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Payslips</CardTitle>
            <CardDescription>Every payslip across pay runs. Employees see theirs once the run is posted.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="w-56 pl-8" placeholder="Name or employee ID" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All years</SelectItem>
                {[thisYear, thisYear - 1, thisYear - 2].map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={month} onValueChange={setMonth}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All months</SelectItem>
                {MONTH_NAMES.map((m, i) => <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All statuses</SelectItem>
                {STATUSES.map(s => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!slips ? (
          <Skeleton className="h-48 w-full" />
        ) : slips.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">No payslips match.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Run</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Paid days</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Deductions</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {slips.map(s => (
                  <TableRow key={s._id} className="cursor-pointer" onClick={() => setOpenSlip(s._id)}>
                    <TableCell>
                      <p className="font-medium">{s.employeeSnapshot.name}</p>
                      <p className="text-xs text-muted-foreground">{s.employeeSnapshot.employeeId}{s.employeeSnapshot.department ? ` · ${s.employeeSnapshot.department}` : ""}</p>
                    </TableCell>
                    <TableCell>{periodLabel(s.year, s.month)}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">{s.runNumber}</TableCell>
                    <TableCell><StatusBadge status={s.status} /></TableCell>
                    <TableCell className="text-right tabular-nums">{s.days.payableDays}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(s.grossEarnings)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(s.totalDeductions)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatINR(s.netPay)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>
      <PayslipDialog payslipId={openSlip} onClose={() => setOpenSlip(null)} />
    </Card>
  );
}

export default function PayslipsPage() {
  return (
    <RequirePayrollView>
      <PayslipRegister />
    </RequirePayrollView>
  );
}
