"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
import { InspectionResultBadge, InspectionStatusBadge } from "@/components/quality/QualityBadges";
import { InspectionFormDialog } from "@/components/quality/InspectionFormDialog";
import {
  INSPECTION_RESULT_LABELS, INSPECTION_STATUS_LABELS, errorMessage, formatDateTime, qualityAPI,
  type Inspection, type InspectionResult, type InspectionStatus, type Pagination, type PickerOption
} from "@/lib/api/qualityAPI";

const PAGE_SIZE = 25;

function InspectionList() {
  const router = useRouter();
  const params = useSearchParams();
  const itp = params.get("itp") || undefined;
  const { hasPermission } = usePermissions();
  const canInspect = hasPermission("quality.inspect");

  const [project, setProject] = useState<PickerOption | null>(null);
  const [status, setStatus] = useState<InspectionStatus | "all">("all");
  const [result, setResult] = useState<InspectionResult | "all">("all");
  const [mine, setMine] = useState(params.get("mine") === "inspector");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Inspection[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => { setPage(1); }, [project, status, result, mine, q, itp]);

  const load = useCallback(async () => {
    try {
      const found = await qualityAPI.inspections({
        project: project?.id, itp, status, result, mine: mine ? "inspector" : undefined, q, page, limit: PAGE_SIZE,
      });
      setRows(found.rows);
      setPagination(found.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load inspections"));
      setRows([]);
      setPagination(null);
    }
  }, [project, itp, status, result, mine, q, page]);

  useEffect(() => { load(); }, [load]);

  const filtered = !!project || status !== "all" || result !== "all" || mine || !!q || !!itp;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Inspection requests</CardTitle>
            <CardDescription>Requests for inspection (RFI) against ITP checkpoints, newest first.</CardDescription>
          </div>
          {canInspect && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Request inspection
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="RFI number, location, chainage or checkpoint" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search inspections" />
          </div>
          <SearchPicker className="w-[240px]" value={project} onChange={setProject} search={searchQualityProjects} placeholder="All projects" />
          <Select value={status} onValueChange={v => setStatus(v as InspectionStatus | "all")}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {(Object.keys(INSPECTION_STATUS_LABELS) as InspectionStatus[]).map(s => <SelectItem key={s} value={s}>{INSPECTION_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={result} onValueChange={v => setResult(v as InspectionResult | "all")}>
            <SelectTrigger className="w-[200px]" aria-label="Result"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any result</SelectItem>
              {(Object.keys(INSPECTION_RESULT_LABELS) as InspectionResult[]).map(r => <SelectItem key={r} value={r}>{INSPECTION_RESULT_LABELS[r]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant={mine ? "default" : "outline"} onClick={() => setMine(m => !m)}>Assigned to me</Button>
          {itp && <Button variant="ghost" onClick={() => router.push("/dashboard/quality/inspections")}>Clear ITP filter</Button>}
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered ? "Nothing matches these filters." : "No inspection requests yet."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>RFI</TableHead>
                  <TableHead>Checkpoint</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Requested for</TableHead>
                  <TableHead>Inspector</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/quality/inspections/${row._id}`)}>
                    <TableCell className="whitespace-nowrap font-medium">
                      {row.rfiNumber}
                      <div className="text-xs text-muted-foreground">{row.itp?.itpNumber}</div>
                    </TableCell>
                    <TableCell className="max-w-[220px] truncate">{row.checkpoint.name}</TableCell>
                    <TableCell className="max-w-[200px]">
                      <div className="truncate">{row.location}</div>
                      {row.chainage && <div className="truncate text-xs text-muted-foreground">{row.chainage}</div>}
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate">{row.project?.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.requestedFor)}</TableCell>
                    <TableCell>{row.inspector?.name || <span className="text-muted-foreground">Any</span>}</TableCell>
                    <TableCell><InspectionStatusBadge status={row.status} /></TableCell>
                    <TableCell><InspectionResultBadge result={row.result} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="request" />
      </CardContent>
      <InspectionFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={saved => { setAdding(false); router.push(`/dashboard/quality/inspections/${saved._id}`); }}
      />
    </Card>
  );
}

export default function InspectionListPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <InspectionList />
    </Suspense>
  );
}
