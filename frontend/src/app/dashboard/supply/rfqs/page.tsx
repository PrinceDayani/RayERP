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
import {
  RFQ_STATUSES, supplyAPI, supplyError, type Pagination, type ProjectRef, type RfqListRow, type RfqStatus
} from "@/lib/api/supplyAPI";
import { formatDate, projectLabel, RFQ_STATUS_LABELS, vendorLabel } from "@/components/supply/format";
import { ProjectPicker } from "@/components/supply/pickers";
import { Pager } from "@/components/supply/Pager";
import { StatusBadge } from "@/components/supply/StatusBadge";
import { RfqFormDialog } from "@/components/supply/RfqFormDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const ALL = "all";

export default function RfqsPage() {
  const router = useRouter();
  const permissions = useSupplyPermissions();
  const [status, setStatus] = useState<RfqStatus | typeof ALL>(ALL);
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<RfqListRow[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listRfqs({ status: status === ALL ? undefined : status, project: project?._id, q, page, limit: 50 });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load RFQs"));
      setRows([]);
      setPagination(null);
    }
  }, [status, project, q, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Requests for quotation</CardTitle>
            <CardDescription>Ask vendors for rates, compare landed prices, and award to raise a purchase order.</CardDescription>
          </div>
          {permissions.manageProcurement && (
            <Button size="sm" className="gap-1.5" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New RFQ
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="RFQ number or title" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search RFQs" />
          </div>
          <Select value={status} onValueChange={v => { setStatus(v as typeof status); setPage(1); }}>
            <SelectTrigger className="w-[160px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {RFQ_STATUSES.map(s => <SelectItem key={s} value={s}>{RFQ_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <ProjectPicker value={project} onChange={p => { setProject(p); setPage(1); }} placeholder="All projects" className="w-[240px]" />
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No RFQs match these filters.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>RFQ</TableHead>
                  <TableHead>Created</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Delivery store</TableHead>
                  <TableHead>Required by</TableHead>
                  <TableHead className="text-right">Lines</TableHead>
                  <TableHead className="text-right">Quotes</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Awarded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(rfq => (
                  <TableRow key={rfq._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/supply/rfqs/${rfq._id}`)}>
                    <TableCell>
                      <div className="whitespace-nowrap font-medium">{rfq.rfqNumber}</div>
                      {rfq.title && <div className="max-w-[240px] truncate text-xs text-muted-foreground">{rfq.title}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(rfq.createdAt)}</TableCell>
                    <TableCell className="max-w-[180px]"><div className="truncate">{projectLabel(rfq.project) || "—"}</div></TableCell>
                    <TableCell className="whitespace-nowrap">{rfq.deliveryStore?.name ?? "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(rfq.requiredBy)}</TableCell>
                    <TableCell className="text-right tabular-nums">{rfq.lineCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{rfq.quoteCount} / {rfq.vendorCount}</TableCell>
                    <TableCell><StatusBadge status={rfq.status} label={RFQ_STATUS_LABELS[rfq.status]} /></TableCell>
                    <TableCell className="max-w-[200px]">
                      {rfq.awardedVendor ? (
                        <>
                          <div className="truncate">{vendorLabel(rfq.awardedVendor)}</div>
                          {rfq.purchaseOrder && <div className="text-xs text-muted-foreground">{rfq.purchaseOrder.poNumber}</div>}
                        </>
                      ) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>
      <RfqFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={rfq => { setCreating(false); router.push(`/dashboard/supply/rfqs/${rfq._id}`); }}
      />
    </Card>
  );
}
