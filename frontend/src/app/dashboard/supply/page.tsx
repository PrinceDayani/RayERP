"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import {
  AlertTriangle, ArrowLeftRight, Boxes, ClipboardCheck, ClipboardList, FileText, IndianRupee, Package, ShoppingCart, Truck, Warehouse
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { supplyAPI, supplyError, type SupplySummary } from "@/lib/api/supplyAPI";
import { formatINR } from "@/components/supply/format";

interface Tile {
  key: keyof SupplySummary;
  label: string;
  href: string;
  icon: typeof Boxes;
  money?: boolean;
  alert?: boolean;
}

const INVENTORY_TILES: Tile[] = [
  { key: "stockValue", label: "Stock value", href: "/dashboard/supply/stock", icon: IndianRupee, money: true },
  { key: "items", label: "Active items", href: "/dashboard/supply/items", icon: Package },
  { key: "stores", label: "Active stores", href: "/dashboard/supply/stores", icon: Warehouse },
  { key: "belowReorder", label: "At or below reorder level", href: "/dashboard/supply/stock", icon: AlertTriangle, alert: true },
  { key: "transfersInTransit", label: "Transfers in transit", href: "/dashboard/supply/issues", icon: ArrowLeftRight },
];

const PROCUREMENT_TILES: Tile[] = [
  { key: "materialRequestsPending", label: "Material requests pending", href: "/dashboard/supply/material-requests", icon: ClipboardList, alert: true },
  { key: "materialRequestsApproved", label: "Approved requests to source", href: "/dashboard/supply/material-requests", icon: ClipboardCheck },
  { key: "rfqsOpen", label: "Open RFQs", href: "/dashboard/supply/rfqs", icon: FileText },
  { key: "posAwaitingApproval", label: "POs awaiting approval", href: "/dashboard/supply/purchase-orders", icon: ShoppingCart, alert: true },
  { key: "posAwaitingReceipt", label: "POs awaiting delivery", href: "/dashboard/supply/grns", icon: Truck },
];

function TileGrid({ title, tiles, summary }: { title: string; tiles: Tile[]; summary: SupplySummary }) {
  const shown = tiles.filter(tile => summary[tile.key] !== undefined);
  if (!shown.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="text-sm font-medium text-muted-foreground">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {shown.map(({ key, label, href, icon: Icon, money, alert }) => {
          const value = summary[key] ?? 0;
          return (
            <Link key={key} href={href}>
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardContent className="flex items-start justify-between gap-2 p-4">
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className={cn("mt-1 text-xl font-semibold tabular-nums", alert && value > 0 && "text-amber-600 dark:text-amber-400")}>
                      {money ? formatINR(value) : value.toLocaleString("en-IN")}
                    </p>
                  </div>
                  <Icon className="h-5 w-5 shrink-0 text-muted-foreground" />
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export default function SupplyOverviewPage() {
  const [summary, setSummary] = useState<SupplySummary | null>(null);

  useEffect(() => {
    supplyAPI.summary()
      .then(setSummary)
      .catch(error => {
        toast.error(supplyError(error, "Could not load the stores and procurement summary"));
        setSummary({});
      });
  }, []);

  if (!summary) return <Skeleton className="h-64 w-full" />;

  return (
    <div className="space-y-6">
      <TileGrid title="Stores" tiles={INVENTORY_TILES} summary={summary} />
      <TileGrid title="Procurement" tiles={PROCUREMENT_TILES} summary={summary} />
      {Object.keys(summary).length === 0 && (
        <p className="py-10 text-center text-sm text-muted-foreground">Nothing to show yet.</p>
      )}
    </div>
  );
}
