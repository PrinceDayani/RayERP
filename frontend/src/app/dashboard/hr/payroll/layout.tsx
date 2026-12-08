"use client";

import { Wallet } from "lucide-react";
import { PayrollNav } from "@/components/hr/payroll/PayrollNav";
import { usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";

// Everyone reaches My Payslips; the section tabs are for payroll staff.
export default function PayrollLayout({ children }: { children: React.ReactNode }) {
  const { canView } = usePayrollAccess();

  return (
    <div className="container-responsive space-y-4 py-4">
      <div className="flex items-center gap-3">
        <div className="rounded-lg bg-[#970E2C]/10 p-2">
          <Wallet className="h-5 w-5 text-[#970E2C]" />
        </div>
        <div>
          <h1 className="text-xl font-semibold">Payroll</h1>
          <p className="text-sm text-muted-foreground">
            {canView ? "Pay runs, payslips, salary structures, advances and full & final settlements" : "Your payslips"}
          </p>
        </div>
      </div>
      {canView && <PayrollNav />}
      {children}
    </div>
  );
}
