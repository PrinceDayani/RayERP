"use client";

import { AlertOctagon, BarChart3, ClipboardCheck, FlaskConical, ListChecks, Settings2, ShieldCheck } from "lucide-react";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { ModuleHeader, NoAccess, SectionNav } from "@/components/quality/common";

const BASE = "/dashboard/quality";

export default function QualityLayout({ children }: { children: React.ReactNode }) {
  const { hasPermission } = usePermissions();
  const { user, loading } = useAuth();

  if (!user && loading) return null;
  if (!hasPermission("quality.view")) return <NoAccess what="quality (QA/QC)" />;

  return (
    <div className="container-responsive space-y-4 py-4">
      <ModuleHeader
        icon={ShieldCheck}
        title="Quality (QA/QC)"
        description="Inspection & test plans, inspection requests, material tests and non-conformances"
      />
      <SectionNav
        base={BASE}
        sections={[
          { href: BASE, label: "Overview", icon: BarChart3 },
          { href: `${BASE}/itps`, label: "ITPs", icon: ListChecks },
          { href: `${BASE}/inspections`, label: "Inspections", icon: ClipboardCheck },
          { href: `${BASE}/tests`, label: "Material tests", icon: FlaskConical },
          { href: `${BASE}/ncrs`, label: "NCRs", icon: AlertOctagon },
          { href: `${BASE}/test-types`, label: "Test types", icon: Settings2 },
        ]}
      />
      {children}
    </div>
  );
}
