"use client";

import { Fragment, Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, ChevronDown, ChevronRight, PackagePlus, Search, SlidersHorizontal, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  MOVEMENT_TYPES, supplyAPI, supplyError,
  type InventoryItem, type InventoryStore, type ItemLedger, type MovementType, type Pagination, type StockAdjustment, type StockSummary
} from "@/lib/api/supplyAPI";
import { formatDate, formatINR, formatQty, formatRate, MOVEMENT_LABELS, projectLabel, REASON_LABELS, storeLabel } from "@/components/supply/format";
import { ItemPicker, StorePicker } from "@/components/supply/pickers";
import { Pager } from "@/components/supply/Pager";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge, ToneBadge } from "@/components/supply/StatusBadge";
import { StockDocumentDialog } from "@/components/supply/StockDocumentDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const ALL = "all";

function SummaryTab({ onOpenLedger }: { onOpenLedger: (item: { _id: string }) => void }) {
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [category, setCategory] = useState(ALL);
  const [belowReorder, setBelowReorder] = useState(false);
  const [includeZero, setIncludeZero] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<StockSummary | null>(null);

  useEffect(() => {
    supplyAPI.itemCategories().then(setCategories).catch(error => toast.error(supplyError(error, "Could not load categories")));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      setData(await supplyAPI.stockSummary({
        store: store?._id, q, category: category === ALL ? undefined : category,
        belowReorder: belowReorder || undefined, includeZero: includeZero || undefined, page, limit: 50,
      }));
    } catch (error) {
      toast.error(supplyError(error, "Could not load the stock summary"));
      setData({ rows: [], totals: { value: 0, belowReorder: 0 }, pagination: { page: 1, limit: 50, total: 0, pages: 1 } });
    }
  }, [store, q, category, belowReorder, includeZero, page]);

  useEffect(() => { load(); }, [load]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Stock summary</CardTitle>
        <CardDescription>Quantity and value per store and item at weighted average cost. Click a row for its movement ledger.</CardDescription>
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <StorePicker value={store} onChange={s => { setStore(s); setPage(1); }} placeholder="All stores" className="w-[240px]" />
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Item code or name" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search items" />
          </div>
          <Select value={category} onValueChange={v => { setCategory(v); setPage(1); }}>
            <SelectTrigger className="w-[170px]" aria-label="Category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="flex items-center gap-2">
            <Switch id="stock-below" checked={belowReorder} onCheckedChange={v => { setBelowReorder(v); setPage(1); }} />
            <Label htmlFor="stock-below" className="text-sm">Below reorder</Label>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="stock-zero" checked={includeZero} onCheckedChange={v => { setIncludeZero(v); setPage(1); }} />
            <Label htmlFor="stock-zero" className="text-sm">Include nil stock</Label>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!data ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap gap-4 text-sm">
              <span>Value <span className="font-semibold tabular-nums">{formatINR(data.totals.value)}</span></span>
              <span className={cn(data.totals.belowReorder > 0 && "text-amber-600 dark:text-amber-400")}>
                At or below reorder level <span className="font-semibold tabular-nums">{data.totals.belowReorder}</span>
              </span>
            </div>
            {data.rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No stock matches these filters.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Store</TableHead>
                      <TableHead>Item</TableHead>
                      <TableHead className="text-right">Quantity</TableHead>
                      <TableHead className="text-right">Avg cost</TableHead>
                      <TableHead className="text-right">Value</TableHead>
                      <TableHead className="text-right">Reorder level</TableHead>
                      <TableHead>Last movement</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.rows.map(row => (
                      <TableRow key={row._id} className="cursor-pointer" onClick={() => onOpenLedger(row.item)}>
                        <TableCell className="whitespace-nowrap">{storeLabel(row.store)}</TableCell>
                        <TableCell className="min-w-[200px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium">{row.item.code}</span>
                            {row.belowReorder && <AlertTriangle className="h-3.5 w-3.5 text-amber-500" aria-label="At or below reorder level" />}
                          </div>
                          <div className="text-xs text-muted-foreground">{row.item.name}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(row.quantity)} {row.item.unit}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatRate(row.avgCost)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(row.value)}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.item.reorderLevel ? formatQty(row.item.reorderLevel) : "—"}</TableCell>
                        <TableCell className="whitespace-nowrap">{formatDate(row.lastMovementAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <Pager pagination={data.pagination} onPage={setPage} />
          </>
        )}
      </CardContent>
    </Card>
  );
}

function LedgerTab({ item, onItem }: { item: InventoryItem | null; onItem: (item: InventoryItem | null) => void }) {
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [type, setType] = useState<MovementType | typeof ALL>(ALL);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ItemLedger | null>(null);

  useEffect(() => { setPage(1); }, [item, store, type, from, to]);

  useEffect(() => {
    if (!item) { setData(null); return; }
    let live = true;
    supplyAPI.itemLedger({ item: item._id, store: store?._id, type: type === ALL ? undefined : type, from, to, page, limit: 50 })
      .then(result => live && setData(result))
      .catch(error => {
        if (!live) return;
        toast.error(supplyError(error, "Could not load the item ledger"));
        setData(null);
      });
    return () => { live = false; };
  }, [item, store, type, from, to, page]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Item movement ledger</CardTitle>
        <CardDescription>Every movement of an item, oldest first, with the store balance after each.</CardDescription>
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <ItemPicker value={item} onChange={onItem} className="w-[300px]" />
          <StorePicker value={store} onChange={setStore} placeholder="All stores" className="w-[220px]" />
          <Select value={type} onValueChange={v => setType(v as MovementType | typeof ALL)}>
            <SelectTrigger className="w-[170px]" aria-label="Movement type"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All movements</SelectItem>
              {MOVEMENT_TYPES.map(t => <SelectItem key={t} value={t}>{MOVEMENT_LABELS[t]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input type="date" className="w-[150px]" aria-label="From" value={from} onChange={e => setFrom(e.target.value)} />
          <Input type="date" className="w-[150px]" aria-label="To" value={to} onChange={e => setTo(e.target.value)} />
        </div>
      </CardHeader>
      <CardContent>
        {!item ? (
          <p className="py-10 text-center text-sm text-muted-foreground">Choose an item to see its movements.</p>
        ) : !data ? (
          <Skeleton className="h-64 w-full" />
        ) : (
          <div className="space-y-3">
            {data.balances.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {data.balances.map(b => (
                  <div key={b._id} className="rounded-md border bg-card px-3 py-2 text-sm">
                    <div className="text-xs text-muted-foreground">{storeLabel(b.store)}</div>
                    <div className="tabular-nums">
                      <span className="font-semibold">{formatQty(b.quantity)} {data.item?.unit}</span>
                      <span className="text-muted-foreground"> · {formatINR(b.value)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {data.rows.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No movements for these filters.</p>
            ) : (
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Store</TableHead>
                      <TableHead>Movement</TableHead>
                      <TableHead>Document</TableHead>
                      <TableHead>Project / activity</TableHead>
                      <TableHead className="text-right">In</TableHead>
                      <TableHead className="text-right">Out</TableHead>
                      <TableHead className="text-right">Rate</TableHead>
                      <TableHead className="text-right">Value</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead className="text-right">Balance value</TableHead>
                      <TableHead>By</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.rows.map(m => (
                      <TableRow key={m._id}>
                        <TableCell className="whitespace-nowrap">{formatDate(m.date)}</TableCell>
                        <TableCell className="whitespace-nowrap">{m.store.code}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {MOVEMENT_LABELS[m.type]}
                            {m.reversalOf && <ToneBadge tone="muted" className="text-[10px]">Reversal</ToneBadge>}
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <div>{m.sourceNumber}</div>
                          {m.remarks && <div className="max-w-[180px] truncate text-xs text-muted-foreground">{m.remarks}</div>}
                        </TableCell>
                        <TableCell className="max-w-[200px]">
                          <div className="truncate">{projectLabel(m.project)}</div>
                          {m.activity && <div className="truncate text-xs text-muted-foreground">{m.activity}</div>}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{m.quantity > 0 ? formatQty(m.quantity) : ""}</TableCell>
                        <TableCell className="text-right tabular-nums">{m.quantity < 0 ? formatQty(-m.quantity) : ""}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatRate(m.rate)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(m.value)}</TableCell>
                        <TableCell className="text-right tabular-nums">{formatQty(m.balanceQty)}</TableCell>
                        <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(m.balanceValue)}</TableCell>
                        <TableCell className="whitespace-nowrap">{m.createdBy?.name ?? ""}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <Pager pagination={data.pagination} onPage={setPage} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function AdjustmentsTab() {
  const permissions = useSupplyPermissions();
  const [kind, setKind] = useState<"OPENING" | "ADJUSTMENT" | typeof ALL>(ALL);
  const [store, setStore] = useState<InventoryStore | null>(null);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<StockAdjustment[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [creating, setCreating] = useState<"OPENING" | "ADJUSTMENT" | null>(null);
  const [cancelling, setCancelling] = useState<StockAdjustment | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listAdjustments({ kind: kind === ALL ? undefined : kind, store: store?._id, page, limit: 50 });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load adjustments"));
      setRows([]);
      setPagination(null);
    }
  }, [kind, store, page]);

  useEffect(() => { load(); }, [load]);

  const cancel = async (reason: string) => {
    if (!cancelling) return;
    try {
      await supplyAPI.cancelAdjustment(cancelling._id, reason);
      toast.success(`${cancelling.adjustmentNumber} cancelled`);
      setCancelling(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not cancel"));
    }
  };

  const canCancel = (doc: StockAdjustment) =>
    doc.status === "posted" && (doc.kind === "OPENING" ? permissions.manageInventory : permissions.adjust);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Opening stock and adjustments</CardTitle>
            <CardDescription>Cancelling reverses the stock and the journal at the original values.</CardDescription>
          </div>
          <div className="flex gap-2">
            {permissions.manageInventory && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setCreating("OPENING")}>
                <PackagePlus className="h-4 w-4" /> Opening stock
              </Button>
            )}
            {permissions.adjust && (
              <Button size="sm" className="gap-1.5" onClick={() => setCreating("ADJUSTMENT")}>
                <SlidersHorizontal className="h-4 w-4" /> New adjustment
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <Select value={kind} onValueChange={v => { setKind(v as typeof kind); setPage(1); }}>
            <SelectTrigger className="w-[170px]" aria-label="Kind"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All documents</SelectItem>
              <SelectItem value="OPENING">Opening stock</SelectItem>
              <SelectItem value="ADJUSTMENT">Adjustments</SelectItem>
            </SelectContent>
          </Select>
          <StorePicker value={store} onChange={s => { setStore(s); setPage(1); }} placeholder="All stores" className="w-[240px]" />
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-48 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No opening stock or adjustments posted.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8" />
                  <TableHead>Number</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Store</TableHead>
                  <TableHead>Kind / reason</TableHead>
                  <TableHead className="text-right">Gain</TableHead>
                  <TableHead className="text-right">Loss</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>By</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(doc => (
                  <Fragment key={doc._id}>
                    <TableRow className="cursor-pointer" onClick={() => setExpanded(expanded === doc._id ? null : doc._id)}>
                      <TableCell>{expanded === doc._id ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</TableCell>
                      <TableCell className="whitespace-nowrap font-medium">{doc.adjustmentNumber}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDate(doc.date)}</TableCell>
                      <TableCell className="whitespace-nowrap">{storeLabel(doc.store)}</TableCell>
                      <TableCell>{doc.kind === "OPENING" ? "Opening stock" : doc.reason ? REASON_LABELS[doc.reason] : "Adjustment"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{doc.totalIn ? formatINR(doc.totalIn) : ""}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{doc.totalOut ? formatINR(doc.totalOut) : ""}</TableCell>
                      <TableCell><StatusBadge status={doc.status} /></TableCell>
                      <TableCell className="whitespace-nowrap">{doc.createdBy?.name ?? ""}</TableCell>
                      <TableCell onClick={e => e.stopPropagation()}>
                        {canCancel(doc) && (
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
                                <span className="tabular-nums">{line.direction === "in" ? "+" : "−"}{formatQty(line.quantity)} {line.item.unit}</span>
                                <span className="tabular-nums text-muted-foreground">@ {formatRate(line.rate)} = {formatINR(line.value)}</span>
                              </li>
                            ))}
                          </ul>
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

      <StockDocumentDialog
        open={!!creating}
        kind={creating ?? "ADJUSTMENT"}
        onClose={() => setCreating(null)}
        onPosted={() => { setCreating(null); load(); }}
      />
      <ReasonDialog
        open={!!cancelling}
        title={`Cancel ${cancelling?.adjustmentNumber ?? ""}?`}
        description="The stock movements and any journal are reversed at their original values. This fails if the stock has since been consumed."
        confirmLabel="Cancel document"
        destructive
        onClose={() => setCancelling(null)}
        onConfirm={cancel}
      />
    </Card>
  );
}

function StockContent() {
  const params = useSearchParams();
  const [tab, setTab] = useState("summary");
  const [ledgerItem, setLedgerItem] = useState<InventoryItem | null>(null);
  const requestedItem = params.get("item");

  useEffect(() => {
    if (!requestedItem || !/^[a-f\d]{24}$/i.test(requestedItem)) return;
    supplyAPI.getItem(requestedItem)
      .then(item => { setLedgerItem(item); setTab("ledger"); })
      .catch(error => toast.error(supplyError(error, "Could not load the item")));
  }, [requestedItem]);

  const openLedger = (item: { _id: string }) => {
    supplyAPI.getItem(item._id)
      .then(full => { setLedgerItem(full); setTab("ledger"); })
      .catch(error => toast.error(supplyError(error, "Could not load the item")));
  };

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList>
        <TabsTrigger value="summary">Summary</TabsTrigger>
        <TabsTrigger value="ledger">Item ledger</TabsTrigger>
        <TabsTrigger value="adjustments">Opening & adjustments</TabsTrigger>
      </TabsList>
      <TabsContent value="summary"><SummaryTab onOpenLedger={openLedger} /></TabsContent>
      <TabsContent value="ledger"><LedgerTab item={ledgerItem} onItem={setLedgerItem} /></TabsContent>
      <TabsContent value="adjustments"><AdjustmentsTab /></TabsContent>
    </Tabs>
  );
}

export default function StockPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <StockContent />
    </Suspense>
  );
}
