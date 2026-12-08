"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { PackageCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  supplyAPI, supplyError,
  type DocStatus, type GoodsReceipt, type InventoryStore, type Pagination, type PendingPurchaseOrder, type VendorRef
} from "@/lib/api/supplyAPI";
import { formatDate, formatINR, formatQty, projectLabel, storeLabel, vendorLabel } from "@/components/supply/format";
import { StorePicker, VendorPicker } from "@/components/supply/pickers";
import { Pager } from "@/components/supply/Pager";
import { StatusBadge, ToneBadge } from "@/components/supply/StatusBadge";
import { GrnDialog } from "@/components/supply/GrnDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const ALL = "all";

function ReceiptsTab() {
  const router = useRouter();
  const permissions = useSupplyPermissions();
  const [status, setStatus] = useState<DocStatus | typeof ALL>(ALL);
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [vendor, setVendor] = useState<VendorRef | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<GoodsReceipt[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const canPickVendor = permissions.viewProcurement || permissions.receive;

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listGoodsReceipts({
        status: status === ALL ? undefined : status, store: store?._id, vendor: vendor?._id, page, limit: 50,
      });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load goods receipts"));
      setRows([]);
      setPagination(null);
    }
  }, [status, store, vendor, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Goods receipts</CardTitle>
        <CardDescription>Each posted receipt moved stock into the store and booked Inventory and input GST against the vendor payable.</CardDescription>
        <div className="flex flex-wrap gap-2 pt-3">
          <Select value={status} onValueChange={v => { setStatus(v as typeof status); setPage(1); }}>
            <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All</SelectItem>
              <SelectItem value="posted">Posted</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          <StorePicker value={store} onChange={s => { setStore(s); setPage(1); }} placeholder="All stores" className="w-[220px]" />
          {canPickVendor && <VendorPicker value={vendor} onChange={v => { setVendor(v); setPage(1); }} placeholder="All vendors" className="w-[220px]" />}
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No goods receipts match these filters.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>GRN</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>PO</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Store</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(grn => (
                  <TableRow key={grn._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/supply/grns/${grn._id}`)}>
                    <TableCell className="whitespace-nowrap font-medium">{grn.grnNumber}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(grn.receiptDate)}</TableCell>
                    <TableCell className="whitespace-nowrap">{grn.poNumber}</TableCell>
                    <TableCell className="max-w-[200px]"><div className="truncate">{vendorLabel(grn.vendor)}</div></TableCell>
                    <TableCell className="whitespace-nowrap">{storeLabel(grn.store)}</TableCell>
                    <TableCell className="whitespace-nowrap">{grn.vendorInvoiceNo || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(grn.grandTotal)}</TableCell>
                    <TableCell><StatusBadge status={grn.status} /></TableCell>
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

function AwaitingTab({ onReceived }: { onReceived: () => void }) {
  const permissions = useSupplyPermissions();
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<PendingPurchaseOrder[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [receiving, setReceiving] = useState<string | null>(null);
  const canSee = permissions.viewProcurement || permissions.receive || permissions.manageInventory;

  const load = useCallback(async () => {
    if (!canSee) { setRows([]); return; }
    try {
      const result = await supplyAPI.pendingPurchaseOrders({ type: "receipt", store: store?._id, page, limit: 50 });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load pending purchase orders"));
      setRows([]);
      setPagination(null);
    }
  }, [canSee, store, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Awaiting delivery</CardTitle>
        <CardDescription>Approved purchase orders with goods still to come, earliest expected delivery first.</CardDescription>
        <div className="pt-3">
          <StorePicker value={store} onChange={s => { setStore(s); setPage(1); }} placeholder="All stores" className="w-[240px]" />
        </div>
      </CardHeader>
      <CardContent>
        {!canSee ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Seeing pending purchase orders needs a procurement permission or inventory.receive.</p>
        ) : !rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No deliveries pending.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>PO</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Deliver to</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead>Pending lines</TableHead>
                  <TableHead className="text-right">Pending value</TableHead>
                  <TableHead className="w-[110px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(po => (
                  <TableRow key={po._id}>
                    <TableCell className="whitespace-nowrap align-top">
                      <Link href={`/dashboard/supply/purchase-orders/${po._id}`} className="font-medium text-[#970E2C] hover:underline">{po.poNumber}</Link>
                      <div className="text-xs text-muted-foreground">{formatDate(po.poDate)}</div>
                    </TableCell>
                    <TableCell className="max-w-[200px] align-top">
                      <div className="truncate">{po.vendorName}</div>
                      {po.project && <div className="truncate text-xs text-muted-foreground">{projectLabel(po.project)}</div>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap align-top">{po.deliveryStore?.name}</TableCell>
                    <TableCell className="whitespace-nowrap align-top">
                      {formatDate(po.expectedDelivery)}
                      {po.overdue && <ToneBadge tone="danger" className="ml-1.5 text-[10px]">Overdue</ToneBadge>}
                    </TableCell>
                    <TableCell className="min-w-[220px] align-top">
                      <ul className="space-y-0.5 text-sm">
                        {po.lines.map(line => (
                          <li key={line._id}>
                            {line.item?.code} <span className="tabular-nums text-muted-foreground">{formatQty(line.pendingQty)} of {formatQty(line.quantity)} {line.unit}</span>
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right align-top tabular-nums">
                      {formatINR(po.lines.reduce((sum, l) => sum + l.pendingValue, 0))}
                    </TableCell>
                    <TableCell className="align-top">
                      {permissions.receive && (
                        <Button size="sm" variant="outline" className="gap-1" onClick={() => setReceiving(po._id)}>
                          <PackageCheck className="h-3.5 w-3.5" /> Receive
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>
      <GrnDialog
        open={!!receiving}
        poId={receiving}
        onClose={() => setReceiving(null)}
        onPosted={() => { setReceiving(null); load(); onReceived(); }}
      />
    </Card>
  );
}

export default function GoodsReceiptsPage() {
  const [tab, setTab] = useState("awaiting");
  const [refresh, setRefresh] = useState(0);

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="awaiting">Awaiting delivery</TabsTrigger>
        <TabsTrigger value="receipts">Goods receipts</TabsTrigger>
      </TabsList>
      <TabsContent value="awaiting"><AwaitingTab onReceived={() => setRefresh(n => n + 1)} /></TabsContent>
      <TabsContent value="receipts"><ReceiptsTab key={refresh} /></TabsContent>
    </Tabs>
  );
}
