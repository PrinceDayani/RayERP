"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Pencil, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { PpeFormDialog } from "@/components/safety/PpeFormDialog";
import { searchEmployees, searchProjects } from "@/components/safety/pickers";
import { usePermissions } from "@/hooks/usePermissions";
import { errorMessage, formatDay, type Pagination, type PickerOption } from "@/lib/api/qualityAPI";
import { PPE_ITEM_LABELS, employeeName, safetyAPI, type PpeIssue, type PpeItem } from "@/lib/api/safetyAPI";

const ALL = "all";
const PAGE_SIZE = 25;

export default function PpeRegisterPage() {
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("safety.manage");

  const [employee, setEmployee] = useState<PickerOption | null>(null);
  const [project, setProject] = useState<PickerOption | null>(null);
  const [item, setItem] = useState(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PpeIssue[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [editing, setEditing] = useState<PpeIssue | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await safetyAPI.ppeIssues({ employee: employee?.id, project: project?.id, item, from, to, page, limit: PAGE_SIZE });
      setRows(result.rows);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the PPE register"));
      setRows([]);
      setPagination(null);
    }
  }, [employee?.id, project?.id, item, from, to, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [from, to]);

  const filtered = !!employee || !!project || item !== ALL || !!from || !!to;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">PPE issue register</CardTitle>
            <CardDescription>Helmets, shoes, harnesses and other protective equipment issued to employees.</CardDescription>
          </div>
          {canManage && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Issue PPE
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2 pt-3">
          <SearchPicker className="w-[240px]" value={employee} onChange={v => { setEmployee(v); setPage(1); }} search={searchEmployees} placeholder="All employees" />
          <SearchPicker className="w-[240px]" value={project} onChange={v => { setProject(v); setPage(1); }} search={searchProjects} placeholder="All projects" />
          <Select value={item} onValueChange={v => { setItem(v); setPage(1); }}>
            <SelectTrigger className="w-[160px]" aria-label="Item"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All items</SelectItem>
              {(Object.keys(PPE_ITEM_LABELS) as PpeItem[]).map(i => <SelectItem key={i} value={i}>{PPE_ITEM_LABELS[i]}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="space-y-1">
            <Label htmlFor="ppe-from" className="text-xs">From</Label>
            <Input id="ppe-from" type="date" className="w-[150px]" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="ppe-to" className="text-xs">To</Label>
            <Input id="ppe-to" type="date" className="w-[150px]" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
          </div>
          {filtered && (
            <Button variant="ghost" onClick={() => { setEmployee(null); setProject(null); setItem(ALL); setFrom(""); setTo(""); setPage(1); }}>Clear</Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{filtered ? "Nothing matches these filters." : "No PPE issued yet."}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Qty</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Issued by</TableHead>
                  <TableHead>Remarks</TableHead>
                  {canManage && <TableHead className="w-[48px]" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id}>
                    <TableCell className="whitespace-nowrap">{formatDay(row.issueDate)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div>{employeeName(row.employee)}</div>
                      {row.employee?.employeeId && <div className="text-xs text-muted-foreground">{row.employee.employeeId}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {PPE_ITEM_LABELS[row.item]}
                      {row.itemDescription && <div className="max-w-[200px] truncate text-xs text-muted-foreground">{row.itemDescription}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{row.quantity}</TableCell>
                    <TableCell>{row.size || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="max-w-[180px] truncate">{row.project?.name || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.issuedBy?.name}</TableCell>
                    <TableCell className="max-w-[220px] truncate">{row.remarks || <span className="text-muted-foreground">—</span>}</TableCell>
                    {canManage && (
                      <TableCell>
                        <Button variant="ghost" size="icon" aria-label="Correct this entry" onClick={() => setEditing(row)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="PPE issue" />
      </CardContent>

      <PpeFormDialog
        open={adding || !!editing}
        issue={editing}
        onClose={() => { setAdding(false); setEditing(null); }}
        onSaved={() => { setAdding(false); setEditing(null); load(); }}
      />
    </Card>
  );
}
