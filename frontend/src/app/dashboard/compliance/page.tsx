"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ChevronLeft, ChevronRight, Gavel, Paperclip, Plus, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/hooks/usePermissions";
import { cn } from "@/lib/utils";
import {
  KIND_LABELS, STATUS_LABELS, TYPE_LABELS,
  complianceAPI, errorMessage, formatDay, formatINR,
  type InstrumentKind, type InstrumentStatus, type Pagination, type RegisterFilters, type RegisterRow
} from "@/lib/api/complianceAPI";
import { ExpiryBadge, StatusBadge, expiryUrgency, urgencyRowClass } from "@/components/compliance/ComplianceBadges";
import { InstrumentFormDialog } from "@/components/compliance/InstrumentFormDialog";

const ALL = "all";
const PAGE_SIZE = 25;
const EXPIRY_WINDOWS = [7, 15, 30, 60];

type Filters = {
  kind: InstrumentKind | typeof ALL;
  status: InstrumentStatus | typeof ALL;
  expiringWithin: string;
  source: "register" | "tender" | typeof ALL;
  q: string;
};

const INITIAL_FILTERS: Filters = { kind: ALL, status: ALL, expiringWithin: ALL, source: ALL, q: "" };

export default function ComplianceRegisterPage() {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("compliance.manage");

  const [filters, setFilters] = useState<Filters>(INITIAL_FILTERS);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<RegisterRow[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [adding, setAdding] = useState(false);

  // Search as the user types, without a request per keystroke.
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters(prev => (prev.q === search.trim() ? prev : { ...prev, q: search.trim() }));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    const params: RegisterFilters = { page, limit: PAGE_SIZE };
    if (filters.kind !== ALL) params.kind = filters.kind;
    if (filters.status !== ALL) params.status = filters.status;
    if (filters.source !== ALL) params.source = filters.source;
    if (filters.expiringWithin !== ALL) params.expiringWithin = Number(filters.expiringWithin);
    if (filters.q) params.q = filters.q;
    try {
      const result = await complianceAPI.list(params);
      setRows(result.rows);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the register"));
      setRows([]);
      setPagination(null);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  const setFilter = <K extends keyof Filters>(key: K, value: Filters[K]) => {
    setFilters(prev => ({ ...prev, [key]: value }));
    setPage(1);
  };

  const open = (row: RegisterRow) => {
    if (row.source === "register") router.push(`/dashboard/compliance/${row._id}`);
    else if (row.tender) router.push(`/dashboard/tenders/${row.tender._id}`);
  };

  const filtered = JSON.stringify(filters) !== JSON.stringify(INITIAL_FILTERS);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Register</CardTitle>
            <CardDescription>
              Soonest expiry first. Tenders&apos; EMD and performance guarantees appear here read-only until a register record is linked to them.
            </CardDescription>
          </div>
          {canManage && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Add instrument
            </Button>
          )}
        </div>

        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Number, bank, insurer or beneficiary"
              value={search}
              onChange={e => setSearch(e.target.value)}
              aria-label="Search the register"
            />
          </div>
          <Select value={filters.kind} onValueChange={v => setFilter("kind", v as Filters["kind"])}>
            <SelectTrigger className="w-[190px]" aria-label="Category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {(Object.keys(KIND_LABELS) as InstrumentKind[]).map(k => <SelectItem key={k} value={k}>{KIND_LABELS[k]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.status} onValueChange={v => setFilter("status", v as Filters["status"])}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {(Object.keys(STATUS_LABELS) as InstrumentStatus[]).map(s => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.expiringWithin} onValueChange={v => setFilter("expiringWithin", v)}>
            <SelectTrigger className="w-[170px]" aria-label="Expiry"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any expiry</SelectItem>
              {EXPIRY_WINDOWS.map(d => <SelectItem key={d} value={String(d)}>Expiring in {d} days</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.source} onValueChange={v => setFilter("source", v as Filters["source"])}>
            <SelectTrigger className="w-[160px]" aria-label="Source"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All sources</SelectItem>
              <SelectItem value="register">Register records</SelectItem>
              <SelectItem value="tender">From tenders</SelectItem>
            </SelectContent>
          </Select>
          {filtered && (
            <Button variant="ghost" onClick={() => { setFilters(INITIAL_FILTERS); setSearch(""); setPage(1); }}>
              Clear
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered ? "Nothing matches these filters." : "No guarantees, policies or registrations recorded yet."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Number</TableHead>
                  <TableHead>Issuer</TableHead>
                  <TableHead>Beneficiary</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Valid till</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Project / tender</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow
                    key={row.key}
                    className={cn("cursor-pointer", urgencyRowClass(expiryUrgency(row.daysLeft, row.effectiveStatus)))}
                    onClick={() => open(row)}
                  >
                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <span>{TYPE_LABELS[row.type]}</span>
                        {row.source === "tender" && (
                          <Badge variant="outline" className="gap-1 text-[10px]" title="From the tender; edit it on the tender">
                            <Gavel className="h-3 w-3" /> Tender
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-1.5">
                        {row.number || <span className="text-muted-foreground">—</span>}
                        {row.attachmentCount > 0 && <Paperclip className="h-3 w-3 text-muted-foreground" aria-label="Has attachments" />}
                      </div>
                    </TableCell>
                    <TableCell>{row.issuer || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="max-w-[200px] truncate">{row.beneficiary || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(row.amount)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        <span>{formatDay(row.validTill)}</span>
                        <ExpiryBadge daysLeft={row.daysLeft} status={row.effectiveStatus} />
                      </div>
                    </TableCell>
                    <TableCell><StatusBadge status={row.effectiveStatus} /></TableCell>
                    <TableCell className="max-w-[220px]">
                      <div className="truncate">{row.project?.name || ""}</div>
                      {row.tender && <div className="truncate text-xs text-muted-foreground">{row.tender.tenderNumber}</div>}
                      {!row.project && !row.tender && <span className="text-muted-foreground">—</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {pagination && pagination.total > 0 && (
          <div className="flex items-center justify-between pt-3 text-sm text-muted-foreground">
            <span>{pagination.total} instrument{pagination.total === 1 ? "" : "s"} · page {pagination.page} of {Math.max(1, pagination.pages)}</span>
            <div className="flex gap-1">
              <Button variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" aria-label="Next page" disabled={page >= pagination.pages} onClick={() => setPage(p => p + 1)}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </CardContent>

      <InstrumentFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={saved => { setAdding(false); router.push(`/dashboard/compliance/${saved._id}`); }}
      />
    </Card>
  );
}
