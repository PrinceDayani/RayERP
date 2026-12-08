"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight, Boxes, ClipboardList, FileText, LayoutDashboard, Package, PackageCheck, Scale, ShoppingCart, Warehouse
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { SupplyPermissions } from "./useSupplyPermissions";

export const SUPPLY_BASE = "/dashboard/supply";

export const SUPPLY_SECTIONS: { href: string; label: string; icon: typeof Boxes; visible: (p: SupplyPermissions) => boolean }[] = [
  { href: "", label: "Overview", icon: LayoutDashboard, visible: p => p.any },
  { href: "/items", label: "Items", icon: Package, visible: p => p.any },
  { href: "/stores", label: "Stores", icon: Warehouse, visible: p => p.any },
  { href: "/stock", label: "Stock", icon: Boxes, visible: p => p.viewInventory },
  { href: "/material-requests", label: "Material Requests", icon: ClipboardList, visible: p => p.viewMaterialRequests },
  { href: "/rfqs", label: "RFQs", icon: FileText, visible: p => p.viewProcurement },
  { href: "/purchase-orders", label: "Purchase Orders", icon: ShoppingCart, visible: p => p.viewPurchaseOrders },
  { href: "/grns", label: "Goods Receipts", icon: PackageCheck, visible: p => p.viewInventory || p.viewProcurement },
  { href: "/issues", label: "Issues & Transfers", icon: ArrowLeftRight, visible: p => p.viewInventory },
  { href: "/reconciliation", label: "Reconciliation", icon: Scale, visible: p => p.viewInventory || p.viewProcurement },
];

export function SupplyNav({ permissions }: { permissions: SupplyPermissions }) {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto border-b">
      {SUPPLY_SECTIONS.filter(section => section.visible(permissions)).map(({ href, label, icon: Icon }) => {
        const target = `${SUPPLY_BASE}${href}`;
        const active = href === "" ? pathname === SUPPLY_BASE : pathname.startsWith(target);
        return (
          <Link
            key={href}
            href={target}
            className={cn(
              "flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
              active ? "border-[#970E2C] text-[#970E2C]" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
