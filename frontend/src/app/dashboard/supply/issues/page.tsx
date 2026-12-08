"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ArrowLeftRight, ChevronDown, ChevronRight, Loader2, PackageMinus, PackagePlus, PackageCheck, Undo2, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  supplyAPI, supplyError,
  type InventoryStore, type MaterialIssue, type Pagination, type ProjectRef, type StockTransfer, type TransferStatus
} from "@/lib/api/supplyAPI";
import { formatDate, formatINR, formatQty, formatRate, projectLabel, storeLabel, todayLocal, toDateInput, TRANSFER_STATUS_LABELS } from "@/components/supply/format";
import { ProjectPicker, StorePicker } from "@/components/supply/pickers";
import { Pager } from "@/components/supply/Pager";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge, ToneBadge } from "@/components/supply/StatusBadge";
import { IssueDialog } from "@/components/supply/IssueDialog";
import { TransferDialog } from "@/components/supply/TransferDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const ALL = "all";

function IssuesTab() {
  const permissions = useSupplyPermissions();
  const [kind, setKind] = useState<"ISSUE" | "RETURN" | typeof ALL>(ALL);
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<MaterialIssue[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [creating, setCreating] = useState<"ISSUE" | "RETURN" | null>(null);
  const [cancelling, setCancelling] = useState<MaterialIssue | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listIssues({ kind: kind === ALL ? undefined : kind, project: project?._id, store: store?._id, page, limit: 50 });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load issues"));
      setRows([]);
      setPagination(null);
    }
  }, [kind, project, store, page]);

  useEffect(() => { load(); }, [load]);

  const cancel = async (reason: string) => {
    if (!cancelling) return;
    try {
      await supplyAPI.cancelIssue(cancelling._id, reason);
      toast.success(`${cancelling.issueNumber} cancelled`);
      setCancelling(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not cancel"));
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Issues and site returns</CardTitle>
            <CardDescription>Issues charge material to a project at average cost; returns bring unused material back.</CardDescription>
          </div>
          {permissions.issue && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setCreating("RETURN")}>
                <PackagePlus className="h-4 w-4" /> Return from site
              </Button>
              <Button size="sm" className="gap-1.5" onClick={() => setCreating("ISSUE")}>
                <PackageMinus className="h-4 w-4" /> Issue material
              </Button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <Select value={kind} onValueChange={v => { setKind(v as typeof kind); setPage(1); }}>
            <SelectTrigger className="w-[150px]" aria-label="Kind"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Issues and returns</SelectItem>
              <SelectItem value="ISSUE">Issues</SelectItem>
              <SelectItem value="RETURN">Returns</SelectItem>
            </SelectContent>
          </Select>
          <ProjectPicker value={project} onChange={p => { setProject(p); setPage(1); }} placeholder="All projects" className="w-[240px]" />
          <StorePicker value={store} onChange={s => { setStore(s); setPage(1); }} placeholder="All stores" className="w-[220px]" />
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No issues or returns match these filters.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Number</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Store</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>To / by</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(doc => (
                  <Fragment key={doc._id}>
                    <TableRow className="cursor-pointer" onClick={() => setExpanded(expanded === doc._id ? null : doc._id)}>
                      <TableCell>{expanded === doc._id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                      <TableCell className="whitespace-nowrap font-medium">{doc.issueNumber}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(doc.date)}</TableCell>
                      <TableCell>
                        <ToneBadge tone={doc.kind === "ISSUE" ? "info" : "success"}>{doc.kind === "ISSUE" ? "Issue" : "Return"}</ToneBadge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{storeLabel(doc.store)}</TableCell>
                      <TableCell className="max-w-[200px]"><div className="truncate">{projectLabel(doc.project)}</div></TableCell>
                      <TableCell className="max-w-[160px]"><div className="truncate">{doc.issuedTo || "—"}</div></TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(doc.totalValue)}</TableCell>
                      <TableCell><StatusBadge status={doc.status} /></TableCell>
                      <TableCell onClick={e => e.stopPropagation()}>
                        {permissions.issue && doc.status === "posted" && (
                          <Button variant="ghost" size="icon" aria-label="Cancel" title="Cancel" onClick={() => setCancelling(doc)}>
                            <XCircle className="h-4 w-4" />
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                    {expanded === doc._id && (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell />
                        <TableCell colSpan={9}>
                          {doc.remarks && <p className="mb-2 text-sm">{doc.remarks}</p>}
                          {doc.status === "cancelled" && (
                            <p className="mb-2 text-sm text-muted-foreground">
                              Cancelled by {doc.cancelledBy?.name ?? "—"} on {formatDate(doc.cancelledAt)}: {doc.cancelReason}
                            </p>
                          )}
                          <ul className="space-y-1 text-sm">
                            {doc.lines.map(line => (
                              <li key={line._id} className="flex flex-wrap gap-x-3">
                                <span className="font-medium">{line.item.code}</span>
                                <span>{line.item.name}</span>
                                <span className="tabular-nums">{formatQty(line.quantity)} {line.item.unit}</span>
                                <span className="tabular-nums text-muted-foreground">@ {formatRate(line.rate)} = {formatINR(line.value)}</span>
                                {line.activity && <span className="text-muted-foreground">· {line.activity}</span>}
                              </li>
                            ))}
                          </ul>
                          <p className="mt-2 text-xs text-muted-foreground">Posted by {doc.createdBy?.name ?? "—"}</p>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>

      <IssueDialog open={!!creating} kind={creating ?? "ISSUE"} onClose={() => setCreating(null)} onPosted={() => { setCreating(null); load(); }} />
      <ReasonDialog
        open={!!cancelling}
        title={`Cancel ${cancelling?.issueNumber ?? ""}?`}
        description="The stock movements and the consumption journal are reversed at their original values."
        confirmLabel="Cancel document"
        destructive
        onClose={() => setCancelling(null)}
        onConfirm={cancel}
      />
    </Card>
  );
}

function ReceiveTransferDialog({ transfer, onClose, onDone }: { transfer: StockTransfer | null; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState(todayLocal());
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (transfer) setDate(todayLocal()); }, [transfer]);

  const receive = async () => {
    if (!transfer) return;
    setBusy(true);
    try {
      await supplyAPI.receiveTransfer(transfer._id, date);
      toast.success(`${transfer.transferNumber} received`);
      onDone();
    } catch (error) {
      toast.error(supplyError(error, "Could not receive the transfer"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!transfer} onOpenChange={value => !value && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Receive {transfer?.transferNumber}</DialogTitle>
          <DialogDescription>
            All {transfer?.lines.length} line(s) enter {transfer ? storeLabel(transfer.toStore) : ""} at the dispatched values ({formatINR(transfer?.totalValue)}).
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="receive-date">Received on</Label>
          <Input id="receive-date" type="date" min={toDateInput(transfer?.dispatchDate)} max={todayLocal()} value={date} onChange={e => setDate(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Back</Button>
          <Button onClick={receive} disabled={busy || !date} className="gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Receive
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TransfersTab() {
  const permissions = useSupplyPermissions();
  const [status, setStatus] = useState<TransferStatus | typeof ALL>(ALL);
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StockTransfer[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [receiving, setReceiving] = useState<StockTransfer | null>(null);
  const [cancelling, setCancelling] = useState<StockTransfer | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listTransfers({ status: status === ALL ? undefined : status, store: store?._id, page, limit: 50 });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load transfers"));
      setRows([]);
      setPagination(null);
    }
  }, [status, store, page]);

  useEffect(() => { load(); }, [load]);

  const cancel = async (reason: string) => {
    if (!cancelling) return;
    try {
      await supplyAPI.cancelTransfer(cancelling._id, reason);
      toast.success(`${cancelling.transferNumber} cancelled`);
      setCancelling(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not cancel the transfer"));
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Transfers between stores</CardTitle>
            <CardDescription>Dispatched stock is in transit until the destination receives it; cancelling returns it to the source.</CardDescription>
          </div>
          {permissions.transfer && (
            <Button size="sm" className="gap-1.5" onClick={() => setCreating(true)}>
              <ArrowLeftRight className="h-4 w-4" /> New transfer
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <Select value={status} onValueChange={v => { setStatus(v as typeof status); setPage(1); }}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              {(Object.keys(TRANSFER_STATUS_LABELS) as TransferStatus[]).map(s => <SelectItem key={s} value={s}>{TRANSFER_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <StorePicker value={store} onChange={s => { setStore(s); setPage(1); }} placeholder="Any store" className="w-[220px]" />
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No transfers match these filters.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Number</TableHead>
                  <TableHead>Dispatched</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Vehicle</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[150px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(t => (
                  <Fragment key={t._id}>
                    <TableRow className="cursor-pointer" onClick={() => setExpanded(expanded === t._id ? null : t._id)}>
                      <TableCell>{expanded === t._id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                      <TableCell className="whitespace-nowrap font-medium">{t.transferNumber}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(t.dispatchDate)}</TableCell>
                      <TableCell className="whitespace-nowrap">{storeLabel(t.fromStore)}</TableCell>
                      <TableCell className="whitespace-nowrap">{storeLabel(t.toStore)}</TableCell>
                      <TableCell className="whitespace-nowrap">{t.vehicleNo || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(t.totalValue)}</TableCell>
                      <TableCell>
                        <StatusBadge status={t.status} label={TRANSFER_STATUS_LABELS[t.status]} />
                        {t.receivedDate && <div className="mt-0.5 text-xs text-muted-foreground">{formatDate(t.receivedDate)}</div>}
                      </TableCell>
                      <TableCell onClick={e => e.stopPropagation()}>
                        {permissions.transfer && t.status === "in_transit" && (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" className="gap-1" onClick={() => setReceiving(t)}>
                              <PackageCheck className="h-3.5 w-3.5" /> Receive
                            </Button>
                            <Button variant="ghost" size="icon" aria-label="Cancel transfer" title="Cancel transfer" onClick={() => setCancelling(t)}>
                              <Undo2 className="h-4 w-4" />
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                    {expanded === t._id && (
                      <TableRow className="bg-muted/30 hover:bg-muted/30">
                        <TableCell />
                        <TableCell colSpan={8}>
                          {t.remarks && <p className="mb-2 text-sm">{t.remarks}</p>}
                          {t.status === "cancelled" && (
                            <p className="mb-2 text-sm text-muted-foreground">
                              Cancelled by {t.cancelledBy?.name ?? "—"} on {formatDate(t.cancelledAt)}: {t.cancelReason}
                            </p>
                          )}
                          <ul className="space-y-1 text-sm">
                            {t.lines.map(line => (
                              <li key={line._id} className="flex flex-wrap gap-x-3">
                                <span className="font-medium">{line.item.code}</span>
                                <span>{line.item.name}</span>
                                <span className="tabular-nums">{formatQty(line.quantity)} {line.item.unit}</span>
                                <span className="tabular-nums text-muted-foreground">@ {formatRate(line.rate)} = {formatINR(line.value)}</span>
                              </li>
                            ))}
                          </ul>
                          <p className="mt-2 text-xs text-muted-foreground">
                            Dispatched by {t.createdBy?.name ?? "—"}{t.receivedBy ? ` · received by ${t.receivedBy.name}` : ""}
                          </p>
                        </TableCell>
                      </TableRow>
                    )}
                  </Fragment>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>

      <TransferDialog open={creating} onClose={() => setCreating(false)} onPosted={() => { setCreating(false); load(); }} />
      <ReceiveTransferDialog transfer={receiving} onClose={() => setReceiving(null)} onDone={() => { setReceiving(null); load(); }} />
      <ReasonDialog
        open={!!cancelling}
        title={`Cancel ${cancelling?.transferNumber ?? ""}?`}
        description="The stock goes back into the source store at the dispatched values."
        confirmLabel="Cancel transfer"
        destructive
        onClose={() => setCancelling(null)}
        onConfirm={cancel}
      />
    </Card>
  );
}

export default function IssuesAndTransfersPage() {
  return (
    <Tabs defaultValue="issues">
      <TabsList>
        <TabsTrigger value="issues">Issues & returns</TabsTrigger>
        <TabsTrigger value="transfers">Transfers</TabsTrigger>
      </TabsList>
      <TabsContent value="issues"><IssuesTab /></TabsContent>
      <TabsContent value="transfers"><TransfersTab /></TabsContent>
    </Tabs>
  );
}
