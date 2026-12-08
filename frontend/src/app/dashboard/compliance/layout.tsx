"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, ListChecks, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";

const BASE = "/dashboard/compliance";

const SECTIONS = [
  { href: BASE, label: "Register", icon: ListChecks },
  { href: `${BASE}/dashboard`, label: "Dashboard", icon: LayoutDashboard },
];

export default function ComplianceLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { hasPermission } = usePermissions();
  const { user, loading } = useAuth();

  if (!user && loading) return null;
  if (!hasPermission("compliance.view")) {
    return (
      <div className="container-responsive py-10 text-center text-sm text-muted-foreground">
        You do not have access to the compliance register.
      </div>
    );
  }

  return (
    <div className="container-responsive space-y-4 py-4">
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-[#970E2C]/10 p-2">
          <ShieldCheck className="h-5 w-5 text-[#970E2C]" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">Guarantees & Compliance</h1>
          <p className="text-sm text-muted-foreground">Bank guarantees, insurance and statutory registrations, with expiry alerts</p>
        </div>
      </div>
      <nav className="flex gap-1 overflow-x-auto border-b">
        {SECTIONS.map(({ href, label, icon: Icon }) => {
          const active = href === BASE ? pathname === BASE || /^\/dashboard\/compliance\/(?!dashboard)[^/]+$/.test(pathname) : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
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
      {children}
    </div>
  );
}
