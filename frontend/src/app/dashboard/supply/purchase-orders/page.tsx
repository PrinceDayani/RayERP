"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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
  PO_STATUSES, supplyAPI, supplyError,
  type InventoryStore, type Pagination, type ProjectRef, type PurchaseOrder, type VendorRef
} from "@/lib/api/supplyAPI";
import { formatDate, formatINR, PO_STATUS_LABELS, projectLabel } from "@/components/supply/format";
import { ProjectPicker, StorePicker, VendorPicker } from "@/components/supply/pickers";
import { Pager } from "@/components/supply/Pager";
import { StatusBadge } from "@/components/supply/StatusBadge";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const ALL = "all";
const OPEN = "approved,partially_received";

export default function PurchaseOrdersPage() {
  const router = useRouter();
  const permissions = useSupplyPermissions();
  const [status, setStatus] = useState<string>(ALL);
  const [vendor, setVendor] = useState<VendorRef | null>(null);
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PurchaseOrder[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listPurchaseOrders({
        status: status === ALL ? undefined : status,
        vendor: vendor?._id, project: project?._id, store: store?._id, q, page, limit: 50,
      });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load purchase orders"));
      setRows([]);
      setPagination(null);
    }
  }, [status, vendor, project, store, q, page]);

  useEffect(() => { load(); }, [load]);

  const reset = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setPage(1); };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Purchase orders</CardTitle>
            <CardDescription>Draft → submitted → approved → received. Raise one directly or by awarding an RFQ.</CardDescription>
          </div>
          {permissions.manageProcurement && (
            <Button asChild size="sm" className="gap-1.5">
              <Link href="/dashboard/supply/purchase-orders/new"><Plus className="h-4 w-4" /> New PO</Link>
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="PO number or vendor" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search purchase orders" />
          </div>
          <Select value={status} onValueChange={reset(setStatus)}>
            <SelectTrigger className="w-[190px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All statuses</SelectItem>
              <SelectItem value={OPEN}>Open for delivery</SelectItem>
              {PO_STATUSES.map(s => <SelectItem key={s} value={s}>{PO_STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <VendorPicker value={vendor} onChange={reset(setVendor)} placeholder="All vendors" className="w-[220px]" />
          <ProjectPicker value={project} onChange={reset(setProject)} placeholder="All projects" className="w-[220px]" />
          <StorePicker value={store} onChange={reset(setStore)} placeholder="All stores" className="w-[200px]" />
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No purchase orders match these filters.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>PO</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Deliver to</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(po => (
                  <TableRow key={po._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/supply/purchase-orders/${po._id}`)}>
                    <TableCell className="whitespace-nowrap font-medium">{po.poNumber}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(po.poDate)}</TableCell>
                    <TableCell className="max-w-[200px]"><div className="truncate">{po.vendorName}</div></TableCell>
                    <TableCell className="max-w-[180px]"><div className="truncate">{projectLabel(po.project) || "—"}</div></TableCell>
                    <TableCell className="whitespace-nowrap">{po.deliveryStore?.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(po.expectedDelivery)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(po.grandTotal)}</TableCell>
                    <TableCell><StatusBadge status={po.status} label={PO_STATUS_LABELS[po.status]} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>
    </Card>
  );
}
