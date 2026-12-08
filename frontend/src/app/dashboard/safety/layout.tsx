"use client";

import { AlertTriangle, BarChart3, ClipboardCheck, Clock, FileKey, HardHat, MessagesSquare, ShieldAlert } from "lucide-react";
import { ModuleHeader, NoAccess, SectionNav, type Section } from "@/components/quality/common";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";

const BASE = "/dashboard/safety";

const SECTIONS: Section[] = [
  { href: BASE, label: "Overview", icon: BarChart3 },
  { href: `${BASE}/incidents`, label: "Incidents", icon: AlertTriangle },
  { href: `${BASE}/permits`, label: "Permits to work", icon: FileKey },
  { href: `${BASE}/toolbox-talks`, label: "Toolbox talks", icon: MessagesSquare },
  { href: `${BASE}/audits`, label: "Audits", icon: ClipboardCheck },
  { href: `${BASE}/ppe`, label: "PPE register", icon: HardHat },
  { href: `${BASE}/man-hours`, label: "Man-hours", icon: Clock },
];

export default function SafetyLayout({ children }: { children: React.ReactNode }) {
  const { hasPermission } = usePermissions();
  const { user, loading } = useAuth();

  if (!user && loading) return null;
  if (!hasPermission("safety.view")) return <NoAccess what="health, safety and environment" />;

  return (
    <div className="container-responsive space-y-4 py-4">
      <ModuleHeader
        icon={ShieldAlert}
        title="Health, Safety & Environment"
        description="Incidents, permits to work, toolbox talks, audits, PPE and LTIFR"
      />
      <SectionNav base={BASE} sections={SECTIONS} />
      {children}
    </div>
  );
}
