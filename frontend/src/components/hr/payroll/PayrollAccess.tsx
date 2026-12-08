"use client";

import { ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { isAdminUser } from "@/lib/permissions";

// Mirrors the API: payroll.view reads, payroll.manage sets rates and structures, payroll.run
// prepares, payroll.approve finalises, posts and pays, payroll.export downloads statutory files.
export function usePayrollAccess() {
  const { hasPermission } = usePermissions();
  const { user } = useAuth();
  return {
    canView: hasPermission("payroll.view"),
    canManage: hasPermission("payroll.manage"),
    canRun: hasPermission("payroll.run"),
    canApprove: hasPermission("payroll.approve"),
    canExport: hasPermission("payroll.export"),
    // Administrators may approve what they prepared.
    isAdmin: isAdminUser(user),
    userId: user?._id,
  };
}

export function NoPayrollAccess() {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-6 text-sm text-muted-foreground">
        <ShieldAlert className="h-5 w-5 shrink-0" />
        You do not have access to payroll. Ask an administrator for the payroll.view permission.
      </CardContent>
    </Card>
  );
}

/** Renders children only for users who can view payroll. */
export function RequirePayrollView({ children }: { children: React.ReactNode }) {
  const { canView } = usePayrollAccess();
  return canView ? <>{children}</> : <NoPayrollAccess />;
}
