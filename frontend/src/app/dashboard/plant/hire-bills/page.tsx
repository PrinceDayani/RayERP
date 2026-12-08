"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { plantAPI, type HireBill } from "@/lib/api/plantAPI";
import { HireBillDialog } from "@/components/plant/HireBillDialog";
import { Pager } from "@/components/plant/Pager";
import { StateBadge } from "@/components/plant/StatusBadge";
import { formatDay, formatINR } from "@/components/plant/format";
import { emptyPage, useLoad, useLookup } from "@/components/plant/useLookup";
import { usePlantPermissions } from "@/components/plant/usePlantPermissions";

export default function HireBillsPage() {
  const router = useRouter();
  const { canManage, canApprove } = usePlantPermissions();
  const [status, setStatus] = useState("all");
  const [vendor, setVendor] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const vendors = useLookup(() => plantAPI.vendors(), true);
  const params = { status, vendor, from, to, page };
  const { data } = useLoad(() => plantAPI.listHireBills(params), JSON.stringify(params), "Could not load hire bills", emptyPage<HireBill>());

  const filterBy = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };
  const filtered = status !== "all" || vendor !== "all" || !!from || !!to;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-2">
          <Select value={status} onValueChange={filterBy(setStatus)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any status</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="posted">Posted</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          <Select value={vendor} onValueChange={filterBy(setVendor)}>
            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All vendors</SelectItem>
              {(vendors || []).map(v => <SelectItem key={v._id} value={v._id}>{v.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <div className="space-y-1">
            <Label htmlFor="bills-from" className="text-xs text-muted-foreground">Bill date from</Label>
            <Input id="bills-from" type="date" className="w-40" value={from} onChange={e => filterBy(setFrom)(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bills-to" className="text-xs text-muted-foreground">to</Label>
            <Input id="bills-to" type="date" className="w-40" value={to} min={from || undefined} onChange={e => filterBy(setTo)(e.target.value)} />
          </div>
        </div>
        {(canManage || canApprove) && (
          <Button onClick={() => setCreating(true)} className="gap-2">
            <Plus className="h-4 w-4" /> New hire bill
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {!data ? (
          <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : data.items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered ? "No hire bills match these filters." : "No hire bills yet."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Bill</TableHead>
                    <TableHead>Vendor</TableHead>
                    <TableHead>Machine</TableHead>
                    <TableHead>Period</TableHead>
                    <TableHead className="text-right">Taxable</TableHead>
                    <TableHead className="text-right">GST</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map(b => (
                    <TableRow key={b._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/plant/hire-bills/${b._id}`)}>
                      <TableCell className="whitespace-nowrap">
                        <Link href={`/dashboard/plant/hire-bills/${b._id}`} className="font-medium hover:underline" onClick={e => e.stopPropagation()}>
                          {b.billNumber}
                        </Link>
                        <span className="block text-xs text-muted-foreground">
                          {formatDay(b.billDate)}{b.vendorInvoiceNumber ? ` · inv ${b.vendorInvoiceNumber}` : ""}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[180px] truncate">{b.vendor?.name}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <span className="font-medium">{b.equipment?.code}</span>
                        <span className="block text-xs text-muted-foreground">{b.equipment?.name}</span>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{formatDay(b.periodFrom)} – {formatDay(b.periodTo)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(b.taxableAmount)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(b.cgst + b.sgst + b.igst)}</TableCell>
                      <TableCell className="whitespace-nowrap text-right font-medium tabular-nums">{formatINR(b.totalAmount)}</TableCell>
                      <TableCell><StateBadge state={b.status} /></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={setPage} />
          </>
        )}
      </CardContent>

      <HireBillDialog
        open={creating}
        onClose={() => setCreating(false)}
        onCreated={bill => {
          setCreating(false);
          router.push(`/dashboard/plant/hire-bills/${bill._id}`);
        }}
      />
    </Card>
  );
}
