"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { Pager } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { ManHoursFormDialog } from "@/components/safety/ManHoursFormDialog";
import { searchProjects } from "@/components/safety/pickers";
import { usePermissions } from "@/hooks/usePermissions";
import { errorMessage, formatDateTime, todayInput, type Pagination, type PickerOption } from "@/lib/api/qualityAPI";
import { safetyAPI, type ManHoursEntry } from "@/lib/api/safetyAPI";

const ALL = "all";
const PAGE_SIZE = 25;
const YEARS_SHOWN = 6;

const monthLabel = (month: string) => {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
};

export default function ManHoursPage() {
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("safety.manage");
  const thisYear = Number(todayInput().slice(0, 4));
  const years = Array.from({ length: YEARS_SHOWN }, (_, i) => String(thisYear - i));

  const [project, setProject] = useState<PickerOption | null>(null);
  const [year, setYear] = useState(String(thisYear));
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ManHoursEntry[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [editing, setEditing] = useState<ManHoursEntry | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<ManHoursEntry | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await safetyAPI.manHours({ project: project?.id, year, page, limit: PAGE_SIZE });
      setRows(result.rows);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load man-hours"));
      setRows([]);
      setPagination(null);
    }
  }, [project?.id, year, page]);

  useEffect(() => { load(); }, [load]);

  const total = (rows || []).reduce((sum, r) => sum + r.manHours, 0);

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await safetyAPI.deleteManHours(deleting._id);
      toast.success("Entry deleted");
      load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not delete the entry"));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Man-hours register</CardTitle>
            <CardDescription>Hours worked per project and month. LTIFR = lost-time injuries × 1,000,000 / man-hours.</CardDescription>
          </div>
          {canManage && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Enter man-hours
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <SearchPicker className="w-[260px]" value={project} onChange={v => { setProject(v); setPage(1); }} search={searchProjects} placeholder="All projects" />
          <Select value={year} onValueChange={v => { setYear(v); setPage(1); }}>
            <SelectTrigger className="w-[130px]" aria-label="Year"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All years</SelectItem>
              {years.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No man-hours entered for this selection.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead className="text-right">Man-hours</TableHead>
                  <TableHead className="text-right">Average workers</TableHead>
                  <TableHead>Notes</TableHead>
                  <TableHead>Last saved</TableHead>
                  {canManage && <TableHead className="w-[96px]" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id}>
                    <TableCell className="whitespace-nowrap">{monthLabel(row.month)}</TableCell>
                    <TableCell className="max-w-[220px] truncate">{row.project?.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.manHours.toLocaleString("en-IN")}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.averageWorkers !== undefined && row.averageWorkers !== null ? row.averageWorkers.toLocaleString("en-IN") : <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell className="max-w-[240px] truncate">{row.notes || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                      {row.updatedBy?.name}{row.updatedAt ? ` · ${formatDateTime(row.updatedAt)}` : ""}
                    </TableCell>
                    {canManage && (
                      <TableCell>
                        <div className="flex">
                          <Button variant="ghost" size="icon" aria-label="Change this entry" onClick={() => setEditing(row)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Delete this entry" className="text-destructive" onClick={() => setDeleting(row)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {rows && rows.length > 0 && (
          <p className="pt-2 text-right text-sm text-muted-foreground">
            Total on this page: <span className="font-medium tabular-nums text-foreground">{total.toLocaleString("en-IN")}</span> man-hours
          </p>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="month" />
      </CardContent>

      <ManHoursFormDialog
        open={adding || !!editing}
        entry={editing}
        onClose={() => { setAdding(false); setEditing(null); }}
        onSaved={() => { setAdding(false); setEditing(null); load(); }}
      />
      <AlertDialog open={!!deleting} onOpenChange={open => { if (!open) setDeleting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting ? `${monthLabel(deleting.month)} for ${deleting.project?.name ?? "the project"}. ` : ""}
              LTIFR for that month will have no man-hours until they are entered again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
