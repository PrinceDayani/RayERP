"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Check, FileText, PackageCheck, Plus, Search, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { usePermissions } from "@/hooks/usePermissions";
import {
  MR_STATUSES, supplyAPI, supplyError,
  type MaterialRequest, type MaterialRequestAction, type MaterialRequestPriority, type MaterialRequestStatus, type Pagination, type ProjectRef
} from "@/lib/api/supplyAPI";
import { formatDate, formatQty, MR_STATUS_LABELS, projectLabel, RFQ_STATUS_LABELS } from "@/components/supply/format";
import { ProjectPicker } from "@/components/supply/pickers";
import { Pager } from "@/components/supply/Pager";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge, ToneBadge } from "@/components/supply/StatusBadge";
import { MaterialRequestDialog } from "@/components/supply/MaterialRequestDialog";
import { RfqFormDialog, type SourceLine } from "@/components/supply/RfqFormDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const ALL = "all";

const ACTION_TEXT: Record<MaterialRequestAction, { title: string; description: string; confirm: string; ask: "required" | "optional" }> = {
  approve: { title: "Approve request", description: "The requester is notified. Approved lines can then be sourced through an RFQ.", confirm: "Approve", ask: "optional" },
  reject: { title: "Reject request", description: "The requester is notified with your reason.", confirm: "Reject", ask: "required" },
  fulfil: { title: "Mark fulfilled", description: "Records that the materials have been arranged; the site confirms receipt from the field app.", confirm: "Mark fulfilled", ask: "optional" },
};

const lineKey = (requestId: string, index: number) => `${requestId}:${index}`;

export default function MaterialRequestsPage() {
  const router = useRouter();
  const permissions = useSupplyPermissions();
  const { user } = useAuth();
  const { isRoot } = usePermissions();
  const [status, setStatus] = useState<MaterialRequestStatus | typeof ALL>("pending");
  const [priority, setPriority] = useState<MaterialRequestPriority | typeof ALL>(ALL);
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<MaterialRequest[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [selected, setSelected] = useState<Map<string, SourceLine>>(new Map());
  const [deciding, setDeciding] = useState<{ request: MaterialRequest; action: MaterialRequestAction } | null>(null);
  const [raising, setRaising] = useState(false);
  const [sourcing, setSourcing] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listMaterialRequests({
        status: status === ALL ? undefined : status,
        priority: priority === ALL ? undefined : priority,
        project: project?._id, q, page, limit: 50,
      });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load material requests"));
      setRows([]);
      setPagination(null);
    }
  }, [status, priority, project, q, page]);

  useEffect(() => { load(); }, [load]);

  const toggleLine = (request: MaterialRequest, index: number, checked: boolean) => {
    setSelected(prev => {
      const next = new Map(prev);
      const key = lineKey(request._id, index);
      if (checked) {
        const item = request.items[index];
        next.set(key, { materialRequest: request._id, mrLine: index, name: item.name, quantity: item.quantity, unit: item.unit, project: request.project });
      } else {
        next.delete(key);
      }
      return next;
    });
  };

  const sources = useMemo(() => Array.from(selected.values()), [selected]);

  const decide = async (note: string) => {
    if (!deciding) return;
    try {
      await supplyAPI.decideMaterialRequest(deciding.request._id, deciding.action, note || undefined);
      toast.success({ approve: "Request approved", reject: "Request rejected", fulfil: "Request marked fulfilled" }[deciding.action]);
      setDeciding(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not update the request"));
    }
  };

  const canDecide = (request: MaterialRequest) => permissions.approve && (isRoot || request.requestedBy?._id !== user?._id);
  const sourcedLines = (request: MaterialRequest) => new Set((request.rfqs ?? []).flatMap(r => r.mrLines));

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Material requests</CardTitle>
            <CardDescription>Raised from site in the Ray Site app or here. Approve or reject pending requests, then source approved lines through an RFQ.</CardDescription>
          </div>
          <div className="flex gap-2">
            {permissions.manageProcurement && sources.length > 0 && (
              <Button size="sm" className="gap-1.5" onClick={() => setSourcing(true)}>
                <FileText className="h-4 w-4" /> Create RFQ from {sources.length} line{sources.length === 1 ? "" : "s"}
              </Button>
            )}
            {permissions.request && (
              <Button size="sm" variant={sources.length ? "outline" : "default"} className="gap-1.5" onClick={() => setRaising(true)}>
                <Plus className="h-4 w-4" /> Raise request
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Material or notes" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search requests" />
          </div>
          <Select value={status} onValueChange={v => { setStatus(v as typeof status); setPage(1); }}>
            <SelectTrigger className="w-[170px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {MR_STATUSES.map(s => <SelectItem key={s} value={s}>{MR_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={priority} onValueChange={v => { setPriority(v as typeof priority); setPage(1); }}>
            <SelectTrigger className="w-[140px]" aria-label="Priority"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Any priority</SelectItem>
              <SelectItem value="urgent">Urgent</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
            </SelectContent>
          </Select>
          <ProjectPicker value={project} onChange={p => { setProject(p); setPage(1); }} placeholder="All projects" className="w-[240px]" />
        </div>
        {status === "approved" && permissions.manageProcurement && (
          <p className="pt-2 text-xs text-muted-foreground">Tick the lines to source, across pages if needed, then create an RFQ.</p>
        )}
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No material requests match these filters.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Raised</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Materials</TableHead>
                  <TableHead>Needed by</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>RFQs</TableHead>
                  <TableHead className="w-[150px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(request => {
                  const sourced = sourcedLines(request);
                  const selectable = request.status === "approved" && permissions.manageProcurement;
                  return (
                    <TableRow key={request._id}>
                      <TableCell className="whitespace-nowrap align-top">
                        <div>{formatDate(request.createdAt)}</div>
                        {request.priority === "urgent" && <ToneBadge tone="danger" className="mt-1 text-[10px]">Urgent</ToneBadge>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap align-top">{request.requestedBy?.name ?? "—"}</TableCell>
                      <TableCell className="max-w-[180px] align-top"><div className="truncate">{projectLabel(request.project) || "—"}</div></TableCell>
                      <TableCell className="min-w-[260px] align-top">
                        <ul className="space-y-1">
                          {request.items.map((item, index) => (
                            <li key={index} className="flex items-center gap-2 text-sm">
                              {selectable && (
                                <Checkbox
                                  aria-label={`Source ${item.name}`}
                                  checked={selected.has(lineKey(request._id, index))}
                                  onCheckedChange={checked => toggleLine(request, index, checked === true)}
                                />
                              )}
                              <span>{item.name}</span>
                              <span className="tabular-nums text-muted-foreground">{formatQty(item.quantity)} {item.unit ?? ""}</span>
                              {sourced.has(index) && <ToneBadge tone="info" className="text-[10px]">In RFQ</ToneBadge>}
                            </li>
                          ))}
                        </ul>
                        {request.notes && <p className="mt-1 text-xs text-muted-foreground">{request.notes}</p>}
                        {request.decisionNote && (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {request.decidedBy?.name ?? "Decision"}: {request.decisionNote}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap align-top">{formatDate(request.neededBy)}</TableCell>
                      <TableCell className="align-top"><StatusBadge status={request.status} label={MR_STATUS_LABELS[request.status]} /></TableCell>
                      <TableCell className="align-top">
                        <div className="flex flex-col gap-1">
                          {(request.rfqs ?? []).map(rfq => (
                            <Link key={rfq._id} href={`/dashboard/supply/rfqs/${rfq._id}`} className="whitespace-nowrap text-sm text-[#970E2C] hover:underline">
                              {rfq.rfqNumber} <span className="text-xs text-muted-foreground">({RFQ_STATUS_LABELS[rfq.status]})</span>
                            </Link>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="align-top">
                        {canDecide(request) && (
                          <div className="flex justify-end gap-1">
                            {request.status === "pending" && (
                              <>
                                <Button size="sm" variant="outline" className="gap-1" onClick={() => setDeciding({ request, action: "approve" })}>
                                  <Check className="h-3.5 w-3.5" /> Approve
                                </Button>
                                <Button size="icon" variant="ghost" aria-label="Reject" title="Reject" onClick={() => setDeciding({ request, action: "reject" })}>
                                  <X className="h-4 w-4" />
                                </Button>
                              </>
                            )}
                            {request.status === "approved" && (
                              <Button size="sm" variant="ghost" className="gap-1" onClick={() => setDeciding({ request, action: "fulfil" })}>
                                <PackageCheck className="h-3.5 w-3.5" /> Fulfilled
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>

      <ReasonDialog
        open={!!deciding}
        title={deciding ? ACTION_TEXT[deciding.action].title : ""}
        description={deciding ? ACTION_TEXT[deciding.action].description : ""}
        confirmLabel={deciding ? ACTION_TEXT[deciding.action].confirm : ""}
        label={deciding?.action === "reject" ? "Reason" : "Note"}
        ask={deciding ? ACTION_TEXT[deciding.action].ask : "optional"}
        destructive={deciding?.action === "reject"}
        onClose={() => setDeciding(null)}
        onConfirm={decide}
      />
      <MaterialRequestDialog open={raising} onClose={() => setRaising(false)} onSaved={() => { setRaising(false); load(); }} />
      <RfqFormDialog
        open={sourcing}
        sources={sources}
        onClose={() => setSourcing(false)}
        onSaved={rfq => { setSourcing(false); setSelected(new Map()); router.push(`/dashboard/supply/rfqs/${rfq._id}`); }}
      />
    </Card>
  );
}
