"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FileText, HandCoins, IdCard, Layers, LogOut, Receipt, Settings } from "lucide-react";
import { cn } from "@/lib/utils";

export const PAYROLL_BASE = "/dashboard/hr/payroll";

export const PAYROLL_SECTIONS = [
  { href: "", label: "Pay Runs", icon: Layers },
  { href: "/payslips", label: "Payslips", icon: Receipt },
  { href: "/structures", label: "Salary Structures", icon: IdCard },
  { href: "/advances", label: "Advances", icon: HandCoins },
  { href: "/settlements", label: "Full & Final", icon: LogOut },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/my", label: "My Payslips", icon: FileText },
];

export function PayrollNav() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto border-b">
      {PAYROLL_SECTIONS.map(({ href, label, icon: Icon }) => {
        const target = `${PAYROLL_BASE}${href}`;
        // Pay Runs owns the base path and run detail pages.
        const active = href === ""
          ? pathname === PAYROLL_BASE || pathname.startsWith(`${PAYROLL_BASE}/runs`)
          : pathname.startsWith(target);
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
