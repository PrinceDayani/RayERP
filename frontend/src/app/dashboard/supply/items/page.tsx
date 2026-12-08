"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { BookOpen, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supplyAPI, supplyError, type InventoryItem, type Pagination } from "@/lib/api/supplyAPI";
import { formatQty } from "@/components/supply/format";
import { Pager } from "@/components/supply/Pager";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge } from "@/components/supply/StatusBadge";
import { ItemFormDialog } from "@/components/supply/ItemFormDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const ALL = "all";

export default function ItemsPage() {
  const permissions = useSupplyPermissions();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [category, setCategory] = useState(ALL);
  const [active, setActive] = useState<"true" | "false" | typeof ALL>("true");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<InventoryItem[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [editing, setEditing] = useState<InventoryItem | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<InventoryItem | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => { setQ(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const loadCategories = useCallback(() => {
    supplyAPI.itemCategories().then(setCategories).catch(error => toast.error(supplyError(error, "Could not load categories")));
  }, []);

  useEffect(() => { loadCategories(); }, [loadCategories]);

  const load = useCallback(async () => {
    try {
      const result = await supplyAPI.listItems({
        q, page, limit: 50,
        category: category === ALL ? undefined : category,
        active: active === ALL ? undefined : active,
      });
      setRows(result.items);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(supplyError(error, "Could not load items"));
      setRows([]);
      setPagination(null);
    }
  }, [q, page, category, active]);

  useEffect(() => { load(); }, [load]);

  const remove = async () => {
    if (!deleting) return;
    try {
      await supplyAPI.deleteItem(deleting._id);
      toast.success("Item deleted");
      setDeleting(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not delete the item"));
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Item master</CardTitle>
            <CardDescription>Materials and consumables, with unit, HSN code, GST rate and reorder level.</CardDescription>
          </div>
          {permissions.manageInventory && (
            <Button size="sm" className="gap-1.5" onClick={() => { setEditing(null); setFormOpen(true); }}>
              <Plus className="h-4 w-4" /> Add item
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Code, name or HSN" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search items" />
          </div>
          <Select value={category} onValueChange={v => { setCategory(v); setPage(1); }}>
            <SelectTrigger className="w-[180px]" aria-label="Category"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>All categories</SelectItem>
              {categories.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={active} onValueChange={v => { setActive(v as typeof active); setPage(1); }}>
            <SelectTrigger className="w-[140px]" aria-label="Status"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="true">Active</SelectItem>
              <SelectItem value="false">Inactive</SelectItem>
              <SelectItem value={ALL}>All</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {q || category !== ALL || active !== "true" ? "No items match these filters." : "No items in the item master yet."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>HSN</TableHead>
                  <TableHead className="text-right">GST</TableHead>
                  <TableHead className="text-right">Reorder level</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[120px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(item => (
                  <TableRow key={item._id}>
                    <TableCell className="whitespace-nowrap font-medium">{item.code}</TableCell>
                    <TableCell className="min-w-[200px]">
                      <div>{item.name}</div>
                      {item.description && <div className="max-w-[320px] truncate text-xs text-muted-foreground">{item.description}</div>}
                    </TableCell>
                    <TableCell>{item.unit}</TableCell>
                    <TableCell>{item.category || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell>{item.hsnCode || <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="text-right tabular-nums">{item.gstRate}%</TableCell>
                    <TableCell className="text-right tabular-nums">{item.reorderLevel ? formatQty(item.reorderLevel) : "—"}</TableCell>
                    <TableCell><StatusBadge status={item.active ? "approved" : "cancelled"} label={item.active ? "Active" : "Inactive"} /></TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {permissions.viewInventory && (
                          <Button asChild variant="ghost" size="icon" aria-label="Stock ledger" title="Stock ledger">
                            <Link href={`/dashboard/supply/stock?item=${item._id}`}><BookOpen className="h-4 w-4" /></Link>
                          </Button>
                        )}
                        {permissions.manageInventory && (
                          <>
                            <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => { setEditing(item); setFormOpen(true); }}>
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => setDeleting(item)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>

      <ItemFormDialog
        open={formOpen}
        item={editing}
        categories={categories}
        onClose={() => setFormOpen(false)}
        onSaved={() => { setFormOpen(false); load(); loadCategories(); }}
      />
      <ReasonDialog
        open={!!deleting}
        title={`Delete ${deleting?.code ?? "item"}?`}
        description="Only an item never used in stock, RFQs, purchase orders or norms can be deleted. Otherwise mark it inactive."
        confirmLabel="Delete"
        ask="none"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      />
    </Card>
  );
}
