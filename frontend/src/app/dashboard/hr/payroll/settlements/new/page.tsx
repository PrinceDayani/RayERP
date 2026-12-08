"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowLeft, Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  errorMessage, formatDay, formatINR, payrollAPI, todayKey, type PayrollEmployee, type SettlementPrefill
} from "@/lib/api/hr/payrollAPI";
import { usePayrollAccess, NoPayrollAccess } from "@/components/hr/payroll/PayrollAccess";
import { EmployeePicker } from "@/components/hr/payroll/EmployeePicker";
import {
  SettlementInputsForm, draftToSettlementInputs, emptySettlementDraft, type SettlementDraft
} from "@/components/hr/payroll/SettlementParts";
import { PAYROLL_BASE } from "@/components/hr/payroll/PayrollNav";

export default function NewSettlementPage() {
  const router = useRouter();
  const { canRun } = usePayrollAccess();
  const [employee, setEmployee] = useState<PayrollEmployee | null>(null);
  const [lastWorkingDay, setLastWorkingDay] = useState(todayKey());
  const [prefill, setPrefill] = useState<SettlementPrefill | null>(null);
  const [draft, setDraft] = useState<SettlementDraft | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  if (!canRun) return <NoPayrollAccess />;

  const loadFigures = async () => {
    if (!employee) return;
    setLoading(true);
    try {
      const p = await payrollAPI.settlementPrefill(employee._id, lastWorkingDay);
      setPrefill(p);
      setDraft({
        ...emptySettlementDraft(lastWorkingDay),
        pendingSalaryDays: p.suggested.pendingSalaryDays ? String(p.suggested.pendingSalaryDays) : "",
        tds: p.suggested.tds ? String(p.suggested.tds) : "",
      });
    } catch (error) {
      toast.error(errorMessage(error, "Could not prepare the settlement"));
    } finally {
      setLoading(false);
    }
  };

  const create = async () => {
    if (!employee || !draft) return;
    setSaving(true);
    try {
      const settlement = await payrollAPI.createSettlement({ ...draftToSettlementInputs(draft), lastWorkingDay, employee: employee._id });
      toast.success(`Settlement ${settlement.number} drafted`);
      router.push(`${PAYROLL_BASE}/settlements/${settlement._id}`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not create the settlement"));
      setSaving(false);
    }
  };

  const reset = () => {
    setPrefill(null);
    setDraft(null);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <Link href={`${PAYROLL_BASE}/settlements`} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3 w-3" /> Full and final settlements
          </Link>
          <CardTitle className="text-base">New full and final settlement</CardTitle>
          <CardDescription>Choose the employee and last working day to load their structure, service and open advances.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-[1fr_200px_auto] md:items-end">
          <div className="space-y-1.5">
            <Label>Employee</Label>
            <EmployeePicker value={employee} includeInactive onChange={e => { setEmployee(e); reset(); }} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fnf-new-lwd">Last working day</Label>
            <Input id="fnf-new-lwd" type="date" value={lastWorkingDay} onChange={e => { setLastWorkingDay(e.target.value); reset(); }} />
          </div>
          <Button onClick={loadFigures} disabled={!employee || !lastWorkingDay || loading} className="gap-2">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Load figures
          </Button>
        </CardContent>
      </Card>

      {prefill && draft && (
        <>
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">{prefill.employee.name}</CardTitle>
              <CardDescription>
                {prefill.employee.employeeId}{prefill.employee.designation ? ` · ${prefill.employee.designation}` : ""} · joined {formatDay(prefill.employee.dateOfJoining)} ·
                service {prefill.service.years}y {prefill.service.months}m {prefill.service.days}d
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {prefill.existingSettlement && (
                <p className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" />
                  Settlement{" "}
                  <Link className="underline" href={`${PAYROLL_BASE}/settlements/${prefill.existingSettlement._id}`}>{prefill.existingSettlement.number}</Link>
                  {" "}({prefill.existingSettlement.status}) already exists. Cancel it before starting another.
                </p>
              )}
              {!prefill.structure ? (
                <p className="flex items-center gap-2 text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" /> No salary structure in force on the last working day. Add one first.
                </p>
              ) : (
                <p className="text-muted-foreground">
                  Structure from {formatDay(prefill.structure.effectiveFrom)}: gross {formatINR(prefill.structure.monthlyGross)} · basic {formatINR(prefill.structure.basic)} · DA {formatINR(prefill.structure.da)}
                </p>
              )}
              {prefill.paidInMonth && (
                <p className="text-muted-foreground">
                  The final month is already in pay run {prefill.paidInMonth.runNumber} ({prefill.paidInMonth.status}), so pending salary days start at 0.
                </p>
              )}
              {prefill.advances.length > 0 && (
                <p className="text-muted-foreground">
                  Open advances recovered from the dues: {prefill.advances.map(a => `${a.number} ${formatINR(a.balance)}`).join(", ")}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Settlement inputs</CardTitle>
              <CardDescription>Gratuity, encashment rate and notice rate follow the payroll settings. The statement is calculated when the draft is saved.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <SettlementInputsForm draft={draft} onChange={setDraft} lockDate />
              <div className="flex justify-end">
                <Button onClick={create} disabled={saving || !prefill.structure || !!prefill.existingSettlement} className="gap-2">
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Create draft
                </Button>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
