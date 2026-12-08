"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Camera, Plus, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager, Pill, useDebounced } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { ClassificationBadge, IncidentStatusBadge, SeverityBadge } from "@/components/safety/SafetyBadges";
import { ReportIncidentDialog } from "@/components/safety/ReportIncidentDialog";
import { searchProjects } from "@/components/safety/pickers";
import { usePermissions } from "@/hooks/usePermissions";
import { errorMessage, formatDateTime, type Pagination, type PickerOption } from "@/lib/api/qualityAPI";
import {
  INCIDENT_CATEGORY_LABELS, INCIDENT_CLASSIFICATION_LABELS, INCIDENT_SEVERITY_LABELS, INCIDENT_STATUS_LABELS, safetyAPI,
  type Incident, type IncidentCategory, type IncidentClassification, type IncidentSeverity, type IncidentStatus
} from "@/lib/api/safetyAPI";

const ALL = "all";
const PAGE_SIZE = 25;

type Filters = { status: string; classification: string; severity: string; category: string };
const INITIAL: Filters = { status: "active", classification: ALL, severity: ALL, category: ALL };

function IncidentsList() {
  const router = useRouter();
  const params = useSearchParams();
  const { hasPermission } = usePermissions();
  const canReport = hasPermission("safety.report");

  const mineActions = params.get("mine") === "actions";
  const overdue = params.get("overdue") === "true";
  const [filters, setFilters] = useState<Filters>(mineActions || overdue ? { ...INITIAL, status: ALL } : INITIAL);
  const [project, setProject] = useState<PickerOption | null>(null);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<Incident[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [reporting, setReporting] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await safetyAPI.incidents({
        ...filters,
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
      toast.error(errorMessage(error, "Could not load incidents"));
      setRows([]);
      setPagination(null);
    }
  }, [filters, project?.id, q, mineActions, overdue, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [q]);

  const setFilter = (key: keyof Filters, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const filtered = JSON.stringify(filters) !== JSON.stringify(INITIAL) || !!project || !!q;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Incidents</CardTitle>
            <CardDescription>Hazards and incidents reported from site and the web, newest first.</CardDescription>
          </div>
          {canReport && (
            <Button size="sm" className="gap-1.5" onClick={() => setReporting(true)}>
              <Plus className="h-4 w-4" /> Report incident
            </Button>
          )}
        </div>

        {(mineActions || overdue) && (
          <div className="flex flex-wrap items-center gap-2 pt-2 text-sm">
            {mineActions && <Pill tone="blue">Incidents with my open actions</Pill>}
            {overdue && <Pill tone="red">Actions overdue</Pill>}
            <Button variant="link" size="sm" className="h-auto p-0" onClick={() => router.replace("/dashboard/safety/incidents")}>
              Show all incidents
            </Button>
          </div>
        )}

        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Search the description" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search incidents" />
          </div>
          <SearchPicker
            className="w-[240px]"
            value={project}
            onChange={v => { setProject(v); setPage(1); }}
            search={searchProjects}
            placeholder="All projects"
          />
          <Select value={filters.status} onValueChange={v => setFilter("status", v)}>
            <SelectTrigger className="w-[160px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Not closed</SelectItem>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {(Object.keys(INCIDENT_STATUS_LABELS) as IncidentStatus[]).map(s => <SelectItem key={s} value={s}>{INCIDENT_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.classification} onValueChange={v => setFilter("classification", v)}>
            <SelectTrigger className="w-[180px]" aria-label="Classification"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All classifications</SelectItem>
              <SelectItem value="unclassified">Unclassified</SelectItem>
              {(Object.keys(INCIDENT_CLASSIFICATION_LABELS) as IncidentClassification[]).map(c => (
                <SelectItem key={c} value={c}>{INCIDENT_CLASSIFICATION_LABELS[c]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filters.severity} onValueChange={v => setFilter("severity", v)}>
            <SelectTrigger className="w-[140px]" aria-label="Severity"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any severity</SelectItem>
              {(Object.keys(INCIDENT_SEVERITY_LABELS) as IncidentSeverity[]).map(s => <SelectItem key={s} value={s}>{INCIDENT_SEVERITY_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.category} onValueChange={v => setFilter("category", v)}>
            <SelectTrigger className="w-[160px]" aria-label="Category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {(Object.keys(INCIDENT_CATEGORY_LABELS) as IncidentCategory[]).map(c => <SelectItem key={c} value={c}>{INCIDENT_CATEGORY_LABELS[c]}</SelectItem>)}
            </SelectContent>
          </Select>
          {filtered && (
            <Button variant="ghost" onClick={() => { setFilters(INITIAL); setProject(null); setSearch(""); setPage(1); }}>Clear</Button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered || mineActions || overdue ? "Nothing matches these filters." : "No incidents reported."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Occurred</TableHead>
                  <TableHead>What happened</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead>Classification</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Reported by</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/safety/incidents/${row._id}`)}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(row.occurredAt)}</TableCell>
                    <TableCell className="max-w-[320px]">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate">{row.description}</span>
                        {row.photos?.length > 0 && <Camera className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Has photos" />}
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{INCIDENT_CATEGORY_LABELS[row.category]}</TableCell>
                    <TableCell><SeverityBadge severity={row.severity} /></TableCell>
                    <TableCell><ClassificationBadge classification={row.classification} /></TableCell>
                    <TableCell className="max-w-[180px] truncate">{row.project?.name || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.reportedBy?.name}</TableCell>
                    <TableCell><IncidentStatusBadge status={row.status} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="incident" />
      </CardContent>

      <ReportIncidentDialog
        open={reporting}
        onClose={() => setReporting(false)}
        onSaved={incident => { setReporting(false); router.push(`/dashboard/safety/incidents/${incident._id}`); }}
      />
    </Card>
  );
}

export default function IncidentsPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <IncidentsList />
    </Suspense>
  );
}
