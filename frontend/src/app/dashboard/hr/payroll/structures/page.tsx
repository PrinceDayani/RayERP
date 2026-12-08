"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDebounce } from "@/hooks/useDebounce";
import { errorMessage, formatDay, formatINR, payrollAPI, type Pagination, type PayrollEmployee } from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView } from "@/components/hr/payroll/PayrollAccess";
import { Pager } from "@/components/hr/payroll/ActionDialogs";
import { PAYROLL_BASE } from "@/components/hr/payroll/PayrollNav";

const ALL = "all";

function StructuresList() {
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState(ALL);
  const [location, setLocation] = useState(ALL);
  const [includeInactive, setIncludeInactive] = useState(false);
  const [page, setPage] = useState(1);
  const [options, setOptions] = useState<{ departments: string[]; locations: string[] }>({ departments: [], locations: [] });
  const [employees, setEmployees] = useState<PayrollEmployee[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const term = useDebounce(search.trim(), 300);

  useEffect(() => {
    payrollAPI.scopeOptions().then(setOptions).catch(error => toast.error(errorMessage(error, "Could not load departments and locations")));
  }, []);

  const load = useCallback(async () => {
    setEmployees(null);
    try {
      const result = await payrollAPI.listEmployees({
        search: term || undefined,
        department: department === ALL ? undefined : department,
        location: location === ALL ? undefined : location,
        status: includeInactive ? "all" : undefined,
        page,
      });
      setEmployees(result.data);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load employees"));
      setEmployees([]);
    }
  }, [term, department, location, includeInactive, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [term, department, location, includeInactive]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Salary structures</CardTitle>
            <CardDescription>The structure in force this month per employee. Open an employee to see revisions or add one.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input className="w-56 pl-8" placeholder="Name or employee ID" value={search} onChange={e => setSearch(e.target.value)} />
            </div>
            <Select value={department} onValueChange={setDepartment}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All departments</SelectItem>
                {options.departments.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={location} onValueChange={setLocation}>
              <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All locations</SelectItem>
                {options.locations.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex items-center gap-2">
              <Switch id="inactive" checked={includeInactive} onCheckedChange={setIncludeInactive} />
              <Label htmlFor="inactive" className="text-sm">Include inactive</Label>
            </div>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!employees ? (
          <Skeleton className="h-48 w-full" />
        ) : employees.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">No employees match.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Employee</TableHead>
                  <TableHead>Department</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead className="text-right">Structure gross</TableHead>
                  <TableHead>Effective from</TableHead>
                  <TableHead>Statutory</TableHead>
                  <TableHead className="text-right">Gross on record</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {employees.map(e => (
                  <TableRow key={e._id}>
                    <TableCell>
                      <Link href={`${PAYROLL_BASE}/structures/${e._id}`} className="font-medium text-[#970E2C] hover:underline dark:text-[#ef6b88]">
                        {e.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{e.employeeId}{e.designation ? ` · ${e.designation}` : ""}{e.status !== "active" ? ` · ${e.status}` : ""}</p>
                    </TableCell>
                    <TableCell className="text-sm">{e.department || "—"}</TableCell>
                    <TableCell className="text-sm">{e.workLocation || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {e.structure ? formatINR(e.structure.monthlyGross) : <span className="text-amber-700 dark:text-amber-400">Not set</span>}
                    </TableCell>
                    <TableCell className="text-sm">{e.structure ? formatDay(e.structure.effectiveFrom) : "—"}</TableCell>
                    <TableCell className="space-x-1">
                      {e.structure?.pfApplicable && <Badge variant="outline">PF</Badge>}
                      {e.structure?.esiApplicable && <Badge variant="outline">ESI</Badge>}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums text-muted-foreground">
                      {e.recordedMonthlyGross !== null ? formatINR(e.recordedMonthlyGross) : "—"}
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
  );
}

export default function SalaryStructuresPage() {
  return (
    <RequirePayrollView>
      <StructuresList />
    </RequirePayrollView>
  );
}
