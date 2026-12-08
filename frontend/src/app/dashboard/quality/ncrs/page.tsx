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
import { Pager, Pill, useDebounced } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { searchQualityProjects } from "@/components/quality/pickers";
import { NcrStatusBadge, SeverityBadge } from "@/components/quality/QualityBadges";
import { NcrFormDialog } from "@/components/quality/NcrFormDialog";
import {
  NCR_SEVERITY_LABELS, NCR_SOURCE_LABELS, NCR_STATUS_LABELS, dayInput, errorMessage, formatDay, qualityAPI, todayInput,
  type Ncr, type NcrSeverity, type NcrSource, type NcrStatus, type Pagination, type PickerOption
} from "@/lib/api/qualityAPI";

const PAGE_SIZE = 25;
type StatusFilter = NcrStatus | "active" | "all";

const readStatus = (value: string | null): StatusFilter =>
  value === "active" || (value && value in NCR_STATUS_LABELS) ? (value as StatusFilter) : "all";

function NcrList() {
  const router = useRouter();
  const params = useSearchParams();
  const { hasPermission } = usePermissions();
  const canInspect = hasPermission("quality.inspect");

  const [project, setProject] = useState<PickerOption | null>(null);
  const [status, setStatus] = useState<StatusFilter>(readStatus(params.get("status")));
  const [severity, setSeverity] = useState<NcrSeverity | "all">("all");
  const [source, setSource] = useState<NcrSource | "all">("all");
  const [mine, setMine] = useState(params.get("mine") === "actions");
  const [overdue, setOverdue] = useState(params.get("overdue") === "true");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Ncr[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => { setPage(1); }, [project, status, severity, source, mine, overdue, q]);

  const load = useCallback(async () => {
    try {
      const found = await qualityAPI.ncrs({
        project: project?.id, status, severity, source,
        mine: mine ? "actions" : undefined, overdue: overdue ? "true" : undefined, q, page, limit: PAGE_SIZE,
      });
      setRows(found.rows);
      setPagination(found.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load NCRs"));
      setRows([]);
      setPagination(null);
    }
  }, [project, status, severity, source, mine, overdue, q, page]);

  useEffect(() => { load(); }, [load]);

  const filtered = !!project || status !== "all" || severity !== "all" || source !== "all" || mine || overdue || !!q;
  const today = todayInput();

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Non-conformance reports</CardTitle>
            <CardDescription>Open → action taken → verified → closed.</CardDescription>
          </div>
          {canInspect && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Raise NCR
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="NCR number, title or location" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search NCRs" />
          </div>
          <SearchPicker className="w-[240px]" value={project} onChange={setProject} search={searchQualityProjects} placeholder="All projects" />
          <Select value={status} onValueChange={v => setStatus(v as StatusFilter)}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Not closed</SelectItem>
              {(Object.keys(NCR_STATUS_LABELS) as NcrStatus[]).map(s => <SelectItem key={s} value={s}>{NCR_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={severity} onValueChange={v => setSeverity(v as NcrSeverity | "all")}>
            <SelectTrigger className="w-[140px]" aria-label="Severity"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any severity</SelectItem>
              {(Object.keys(NCR_SEVERITY_LABELS) as NcrSeverity[]).map(s => <SelectItem key={s} value={s}>{NCR_SEVERITY_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={source} onValueChange={v => setSource(v as NcrSource | "all")}>
            <SelectTrigger className="w-[150px]" aria-label="Source"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any source</SelectItem>
              {(Object.keys(NCR_SOURCE_LABELS) as NcrSource[]).map(s => <SelectItem key={s} value={s}>{NCR_SOURCE_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant={mine ? "default" : "outline"} onClick={() => setMine(m => !m)}>My actions</Button>
          <Button variant={overdue ? "default" : "outline"} onClick={() => setOverdue(o => !o)}>Overdue actions</Button>
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered ? "Nothing matches these filters." : "No non-conformances raised yet."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>NCR</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Actions</TableHead>
                  <TableHead>Raised</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => {
                  const open = row.actions.filter(a => a.status !== "done");
                  const late = row.status !== "closed" && open.some(a => dayInput(a.dueDate) < today);
                  return (
                    <TableRow key={row._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/quality/ncrs/${row._id}`)}>
                      <TableCell className="whitespace-nowrap font-medium">{row.ncrNumber}</TableCell>
                      <TableCell className="max-w-[260px] truncate">{row.title}</TableCell>
                      <TableCell className="max-w-[180px] truncate">{row.project?.name}</TableCell>
                      <TableCell>{NCR_SOURCE_LABELS[row.source]}</TableCell>
                      <TableCell><SeverityBadge severity={row.severity} /></TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="tabular-nums">{row.actions.length - open.length}/{row.actions.length} done</span>
                          {late && <Pill tone="red">Overdue</Pill>}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{formatDay(row.createdAt)}</TableCell>
                      <TableCell><NcrStatusBadge status={row.status} /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="NCR" />
      </CardContent>
      <NcrFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={saved => { setAdding(false); router.push(`/dashboard/quality/ncrs/${saved._id}`); }}
      />
    </Card>
  );
}

export default function NcrListPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <NcrList />
    </Suspense>
  );
}
