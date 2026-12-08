"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, ClipboardList, Receipt, Truck, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";

const BASE = "/dashboard/plant";

export const PLANT_SECTIONS = [
  { href: "/equipment", label: "Equipment", icon: Truck },
  { href: "/logs", label: "Daily Logs", icon: ClipboardList },
  { href: "/hire-bills", label: "Hire Bills", icon: Receipt },
  { href: "/maintenance", label: "Maintenance", icon: Wrench },
  { href: "/reports", label: "Reports", icon: BarChart3 },
];

export function PlantNav() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto border-b">
      {PLANT_SECTIONS.map(({ href, label, icon: Icon }) => {
        const target = `${BASE}${href}`;
        const active = pathname.startsWith(target);
        return (
          <Link
            key={href}
            href={target}
            className={cn(
              "flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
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
