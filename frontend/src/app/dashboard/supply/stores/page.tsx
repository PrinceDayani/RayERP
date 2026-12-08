"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { PackagePlus, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supplyAPI, supplyError, type InventoryStore, type Pagination } from "@/lib/api/supplyAPI";
import { formatINR, projectLabel } from "@/components/supply/format";
import { Pager } from "@/components/supply/Pager";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge } from "@/components/supply/StatusBadge";
import { StoreFormDialog } from "@/components/supply/StoreFormDialog";
import { StockDocumentDialog } from "@/components/supply/StockDocumentDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

export default function StoresPage() {
  const permissions = useSupplyPermissions();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<InventoryStore[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [editing, setEditing] = useState<InventoryStore | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<InventoryStore | null>(null);
  const [openingFor, setOpeningFor] = useState<InventoryStore | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listStores({ q, page, limit: 50, active: activeOnly ? "true" : undefined });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load stores"));
      setRows([]);
      setPagination(null);
    }
  }, [q, page, activeOnly]);

  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    if (!deleting) return;
    try {
      await supplyAPI.deleteStore(deleting._id);
      toast.success("Store deleted");
      setDeleting(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not delete the store"));
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Stores</CardTitle>
            <CardDescription>Site stores belong to a project; central warehouses have none. Stock is valued at weighted average cost per store.</CardDescription>
          </div>
          {permissions.manageInventory && (
            <Button size="sm" className="gap-1.5" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus className="h-4 w-4" /> Add store
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Code or name" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search stores" />
          </div>
          <div className="flex items-center gap-2">
            <Switch id="stores-active" checked={activeOnly} onCheckedChange={v => { setActiveOnly(v); setPage(1); }} />
            <Label htmlFor="stores-active" className="text-sm">Active only</Label>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{q ? "No stores match this search." : "No stores set up yet."}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Location</TableHead>
                  <TableHead>Storekeeper</TableHead>
                  <TableHead className="text-right">Items in stock</TableHead>
                  <TableHead className="text-right">Stock value</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[120px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(store => (
                  <TableRow key={store._id}>
                    <TableCell className="whitespace-nowrap font-medium">{store.code}</TableCell>
                    <TableCell>
                      <div>{store.name}</div>
                      {store.address && <div className="max-w-[260px] truncate text-xs text-muted-foreground">{store.address}</div>}
                    </TableCell>
                    <TableCell>{store.project ? projectLabel(store.project) : <span className="text-muted-foreground">Central</span>}</TableCell>
                    <TableCell>{store.location?.name || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell>{store.storekeeper?.name || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">{store.itemsInStock ?? 0}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(store.stockValue)}</TableCell>
                    <TableCell><StatusBadge status={store.active ? "approved" : "cancelled"} label={store.active ? "Active" : "Inactive"} /></TableCell>
                    <TableCell>
                      {permissions.manageInventory && (
                        <div className="flex justify-end gap-1">
                          {store.active && (
                            <Button variant="ghost" size="icon" aria-label="Opening stock" title="Opening stock" onClick={() => setOpeningFor(store)}>
                              <PackagePlus className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => { setEditing(store); setFormOpen(true); }}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setDeleting(store)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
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

      <StoreFormDialog open={formOpen} store={editing} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); load(); }} />
      <StockDocumentDialog
        open={!!openingFor}
        kind="OPENING"
        store={openingFor}
        onClose={() => setOpeningFor(null)}
        onPosted={() => { setOpeningFor(null); load(); }}
      />
      <ReasonDialog
        open={!!deleting}
        title={`Delete ${deleting?.code ?? "store"}?`}
        description="Only a store with no stock movements or purchase documents can be deleted. Otherwise mark it inactive."
        confirmLabel="Delete"
        ask="none"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      />
    </Card>
  );
}
