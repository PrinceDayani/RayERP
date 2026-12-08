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
import { Pager, Pill, useDebounced } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { AuditStatusBadge, ScoreBadge } from "@/components/safety/SafetyBadges";
import { AuditFormDialog } from "@/components/safety/AuditFormDialog";
import { searchProjects } from "@/components/safety/pickers";
import { usePermissions } from "@/hooks/usePermissions";
import { errorMessage, formatDay, type Pagination, type PickerOption } from "@/lib/api/qualityAPI";
import { AUDIT_STATUS_LABELS, AUDIT_TYPE_LABELS, safetyAPI, type AuditStatus, type AuditType, type SafetyAudit } from "@/lib/api/safetyAPI";

const ALL = "all";
const PAGE_SIZE = 25;

function AuditsList() {
  const router = useRouter();
  const params = useSearchParams();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("safety.manage");

  const mineActions = params.get("mine") === "actions";
  const overdue = params.get("overdue") === "true";
  const [status, setStatus] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [project, setProject] = useState<PickerOption | null>(null);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<SafetyAudit[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await safetyAPI.audits({
        status,
        type,
        project: project?.id,
        q,
        mine: mineActions ? "actions" : undefined,
        overdue: overdue ? "true" : undefined,
        page,
        limit: PAGE_SIZE,
      });
      setRows(result.rows);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load audits"));
      setRows([]);
      setPagination(null);
    }
  }, [status, type, project?.id, q, mineActions, overdue, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [q]);

  const filtered = status !== ALL || type !== ALL || !!project || !!q;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Safety audits and inspections</CardTitle>
            <CardDescription>Checklists scored on the compliant share of the applicable items.</CardDescription>
          </div>
          {canManage && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> New audit
            </Button>
          )}
        </div>
        {(mineActions || overdue) && (
          <div className="flex flex-wrap items-center gap-2 pt-2 text-sm">
            {mineActions && <Pill tone="blue">Audits with my open corrective actions</Pill>}
            {overdue && <Pill tone="red">Actions overdue</Pill>}
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() => router.replace("/dashboard/safety/audits")}>
              Show all audits
            </Button>
          </div>
        )}
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Number, title or area" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search audits" />
          </div>
          <SearchPicker className="w-[240px]" value={project} onChange={v => { setProject(v); setPage(1); }} search={searchProjects} placeholder="All projects" />
          <Select value={status} onValueChange={v => { setStatus(v); setPage(1); }}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {(Object.keys(AUDIT_STATUS_LABELS) as AuditStatus[]).map(s => <SelectItem key={s} value={s}>{AUDIT_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={type} onValueChange={v => { setType(v); setPage(1); }}>
            <SelectTrigger className="w-[160px]" aria-label="Type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All types</SelectItem>
              {(Object.keys(AUDIT_TYPE_LABELS) as AuditType[]).map(t => <SelectItem key={t} value={t}>{AUDIT_TYPE_LABELS[t]}</SelectItem>)}
            </SelectContent>
          </Select>
          {filtered && (
            <Button variant="ghost" onClick={() => { setStatus(ALL); setType(ALL); setProject(null); setSearch(""); setPage(1); }}>Clear</Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered || mineActions || overdue ? "Nothing matches these filters." : "No audits recorded yet."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Auditor</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/safety/audits/${row._id}`)}>
                    <TableCell className="whitespace-nowrap font-medium">{row.auditNumber}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDay(row.auditDate)}</TableCell>
                    <TableCell className="max-w-[260px]">
                      <div className="truncate">{row.title}</div>
                      {row.area && <div className="truncate text-xs text-muted-foreground">{row.area}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{AUDIT_TYPE_LABELS[row.type]}</TableCell>
                    <TableCell className="max-w-[180px] truncate">{row.project?.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.auditor?.name}</TableCell>
                    <TableCell><ScoreBadge score={row.score} /></TableCell>
                    <TableCell><AuditStatusBadge status={row.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="audit" />
      </CardContent>

      <AuditFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={audit => { setAdding(false); router.push(`/dashboard/safety/audits/${audit._id}`); }}
      />
    </Card>
  );
}

export default function AuditsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <AuditsList />
    </Suspense>
  );
}
