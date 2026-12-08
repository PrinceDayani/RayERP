"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Plus, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager, useDebounced } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { PermitStatusBadge, permitExpired } from "@/components/safety/SafetyBadges";
import { PermitFormDialog } from "@/components/safety/PermitFormDialog";
import { searchProjects } from "@/components/safety/pickers";
import { usePermissions } from "@/hooks/usePermissions";
import { cn } from "@/lib/utils";
import { errorMessage, formatDateTime, type Pagination, type PickerOption } from "@/lib/api/qualityAPI";
import { PERMIT_STATUS_LABELS, PERMIT_TYPE_LABELS, safetyAPI, type Permit, type PermitStatus, type PermitType } from "@/lib/api/safetyAPI";

const ALL = "all";
const PAGE_SIZE = 25;

function PermitsList() {
  const router = useRouter();
  const params = useSearchParams();
  const { hasPermission } = usePermissions();
  const canRequest = hasPermission("safety.report");

  const [status, setStatus] = useState("open");
  const [type, setType] = useState(ALL);
  const [expired, setExpired] = useState(params.get("expired") === "true");
  // A project in the URL (from the overview) preselects the filter.
  const [project, setProject] = useState<PickerOption | null>(() => {
    const id = params.get("project");
    return id ? { id, label: params.get("projectName") || "Selected project" } : null;
  });
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Permit[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [requesting, setRequesting] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await safetyAPI.permits({
        status: expired ? undefined : status,
        type,
        expired: expired ? "true" : undefined,
        project: project?.id,
        q,
        page,
        limit: PAGE_SIZE,
      });
      setRows(result.rows);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load permits"));
      setRows([]);
      setPagination(null);
    }
  }, [status, type, expired, project?.id, q, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [q]);

  const filtered = status !== "open" || type !== ALL || expired || !!project || !!q;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Permits to work</CardTitle>
            <CardDescription>Requested, approved by a safety manager, started once every precaution is in place, then closed.</CardDescription>
          </div>
          {canRequest && (
            <Button size="sm" className="gap-1.5" onClick={() => setRequesting(true)}>
              <Plus className="h-4 w-4" /> Request permit
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Permit number, location or work" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search permits" />
          </div>
          <SearchPicker className="w-[240px]" value={project} onChange={v => { setProject(v); setPage(1); }} search={searchProjects} placeholder="All projects" />
          <Select value={status} onValueChange={v => { setStatus(v); setPage(1); }} disabled={expired}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {(Object.keys(PERMIT_STATUS_LABELS) as PermitStatus[]).map(s => <SelectItem key={s} value={s}>{PERMIT_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={type} onValueChange={v => { setType(v); setPage(1); }}>
            <SelectTrigger className="w-[170px]" aria-label="Type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All types</SelectItem>
              {(Object.keys(PERMIT_TYPE_LABELS) as PermitType[]).map(t => <SelectItem key={t} value={t}>{PERMIT_TYPE_LABELS[t]}</SelectItem>)}
            </SelectContent>
          </Select>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={expired} onCheckedChange={v => { setExpired(v === true); setPage(1); }} />
            Open past validity
          </label>
          {filtered && (
            <Button variant="ghost" onClick={() => { setStatus("open"); setType(ALL); setExpired(false); setProject(null); setSearch(""); setPage(1); }}>
              Clear
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{filtered ? "Nothing matches these filters." : "No open permits."}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Permit</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Valid from</TableHead>
                  <TableHead>Valid to</TableHead>
                  <TableHead>Receiver</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow
                    key={row._id}
                    className={cn("cursor-pointer", permitExpired(row) && "bg-destructive/5 hover:bg-destructive/10")}
                    onClick={() => router.push(`/dashboard/safety/permits/${row._id}`)}
                  >
                    <TableCell className="whitespace-nowrap font-medium">{row.ptwNumber}</TableCell>
                    <TableCell className="whitespace-nowrap">{PERMIT_TYPE_LABELS[row.type]}</TableCell>
                    <TableCell className="max-w-[200px] truncate">{row.location}</TableCell>
                    <TableCell className="max-w-[180px] truncate">{row.project?.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.validFrom)}</TableCell>
                    <TableCell className={cn("whitespace-nowrap", permitExpired(row) && "font-medium text-destructive")}>{formatDateTime(row.validTo)}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.receiver?.name}</TableCell>
                    <TableCell><PermitStatusBadge status={row.status} validTo={row.validTo} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="permit" />
      </CardContent>

      <PermitFormDialog
        open={requesting}
        onClose={() => setRequesting(false)}
        onSaved={permit => { setRequesting(false); router.push(`/dashboard/safety/permits/${permit._id}`); }}
      />
    </Card>
  );
}

export default function PermitsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <PermitsList />
    </Suspense>
  );
}
