"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Plus, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/hooks/usePermissions";
import { Pager, useDebounced } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { searchQualityProjects } from "@/components/quality/pickers";
import { ItpStatusBadge } from "@/components/quality/QualityBadges";
import { ItpFormDialog } from "@/components/quality/ItpFormDialog";
import {
  ITP_STATUS_LABELS, errorMessage, formatDay, qualityAPI,
  type Itp, type ItpStatus, type Pagination, type PickerOption
} from "@/lib/api/qualityAPI";

const PAGE_SIZE = 25;

export default function ItpListPage() {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("quality.manage");

  const [project, setProject] = useState<PickerOption | null>(null);
  const [status, setStatus] = useState<ItpStatus | "all">("all");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Itp[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => { setPage(1); }, [project, status, q]);

  const load = useCallback(async () => {
    try {
      const result = await qualityAPI.itps({ project: project?.id, status, q, page, limit: PAGE_SIZE });
      setRows(result.rows);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load ITPs"));
      setRows([]);
      setPagination(null);
    }
  }, [project, status, q, page]);

  useEffect(() => { load(); }, [load]);

  const filtered = !!project || status !== "all" || !!q;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Inspection & test plans</CardTitle>
            <CardDescription>Checkpoints per activity, with hold, witness and review points.</CardDescription>
          </div>
          {canManage && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> New ITP
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Number, title or activity" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search ITPs" />
          </div>
          <SearchPicker className="w-[260px]" value={project} onChange={setProject} search={searchQualityProjects} placeholder="All projects" />
          <Select value={status} onValueChange={v => setStatus(v as ItpStatus | "all")}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {(Object.keys(ITP_STATUS_LABELS) as ItpStatus[]).map(s => <SelectItem key={s} value={s}>{ITP_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered ? "Nothing matches these filters." : "No inspection & test plans yet."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Activity</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead className="text-right">Checkpoints</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/quality/itps/${row._id}`)}>
                    <TableCell className="whitespace-nowrap font-medium">{row.itpNumber}</TableCell>
                    <TableCell className="max-w-[240px] truncate">{row.title}</TableCell>
                    <TableCell className="max-w-[200px] truncate">{row.activity}</TableCell>
                    <TableCell className="max-w-[200px] truncate">{row.project?.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.checkpoints?.length ?? 0}</TableCell>
                    <TableCell><ItpStatusBadge status={row.status} /></TableCell>
                    <TableCell className="whitespace-nowrap">{formatDay(row.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="plan" />
      </CardContent>
      <ItpFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={saved => { setAdding(false); router.push(`/dashboard/quality/itps/${saved._id}`); }}
      />
    </Card>
  );
}
