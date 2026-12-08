"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  errorMessage, formatDateTime, formatDay, formatINR, payrollAPI, type EmployeeStructures, type SalaryStructure
} from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView, usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";
import { ConfirmDialog, type ConfirmState } from "@/components/hr/payroll/ActionDialogs";
import { StructureForm, draftToInput, type StructureDraft } from "@/components/hr/payroll/StructureForm";
import { PAYROLL_BASE } from "@/components/hr/payroll/PayrollNav";

const monthOf = (iso: string) => iso.slice(0, 7);
const thisMonth = () => new Date().toLocaleDateString("en-CA").slice(0, 7);
const text = (n?: number) => (n ? String(n) : "");

const fromStructure = (s: SalaryStructure, keepId: boolean): StructureDraft => ({
  id: keepId ? s._id : undefined,
  effectiveFrom: keepId ? monthOf(s.effectiveFrom) : thisMonth(),
  basic: text(s.basic),
  da: text(s.da),
  hra: text(s.hra),
  conveyance: text(s.conveyance),
  specialAllowance: text(s.specialAllowance),
  otherAllowances: (s.otherAllowances || []).map(a => ({ name: a.name, amount: String(a.amount) })),
  pfApplicable: s.pfApplicable,
  esiApplicable: s.esiApplicable,
  esiIpNumber: s.esiIpNumber || "",
  ptState: s.ptState || "",
  remarks: keepId ? s.remarks || "" : "",
});

function EmployeeStructuresView() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const { canManage } = usePayrollAccess();
  const [data, setData] = useState<EmployeeStructures | null>(null);
  const [draft, setDraft] = useState<StructureDraft | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await payrollAPI.getEmployeeStructures(employeeId));
    } catch (error) {
      toast.error(errorMessage(error, "Could not load salary structures"));
    }
  }, [employeeId]);

  useEffect(() => { load(); }, [load]);

  if (!data) return <Skeleton className="h-96 w-full" />;

  const { employee, fromEmployeeRecord: rec, history } = data;

  // A first revision starts from the employee record, which holds only a monthly gross: it goes
  // into Basic for HR to split.
  const newDraft = (): StructureDraft => history.length
    ? fromStructure(history[0], false)
    : {
      effectiveFrom: thisMonth(),
      basic: rec.monthlyGross ? String(rec.monthlyGross) : "",
      da: "", hra: "", conveyance: "", specialAllowance: "",
      otherAllowances: [],
      pfApplicable: rec.pfApplicable,
      esiApplicable: rec.esiApplicable,
      esiIpNumber: "",
      ptState: rec.ptState || "",
      remarks: "",
    };

  const save = async (d: StructureDraft) => {
    try {
      const input = draftToInput(d);
      if (d.id) await payrollAPI.updateStructure(d.id, input);
      else await payrollAPI.createStructure({ ...input, employee: employee._id });
      toast.success(d.id ? "Revision updated" : "Revision added");
      setDraft(null);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the revision"));
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <Link href={`${PAYROLL_BASE}/structures`} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3 w-3" /> Salary structures
              </Link>
              <CardTitle className="text-base">{employee.name}</CardTitle>
              <CardDescription>
                {employee.employeeId}{employee.designation ? ` · ${employee.designation}` : ""}{employee.department ? ` · ${employee.department}` : ""}
                {employee.workLocation ? ` · ${employee.workLocation}` : ""} · joined {formatDay(employee.dateOfJoining)}
                {employee.status !== "active" ? ` · ${employee.status}` : ""}
              </CardDescription>
            </div>
            {canManage && (
              <Button size="sm" className="gap-1.5" onClick={() => setDraft(newDraft())}>
                <Plus className="h-4 w-4" /> New revision
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
            <div><p className="text-xs text-muted-foreground">Monthly gross on record</p><p className="font-medium">{rec.monthlyGross !== null ? formatINR(rec.monthlyGross) : "—"}</p></div>
            <div><p className="text-xs text-muted-foreground">Monthly TDS on record</p><p className="font-medium">{rec.monthlyTds !== null ? formatINR(rec.monthlyTds) : "Not set (TDS 0)"}</p></div>
            <div><p className="text-xs text-muted-foreground">Category</p><p className="font-medium">{rec.employmentCategory || "—"}</p></div>
            <div><p className="text-xs text-muted-foreground">PT state</p><p className="font-medium">{rec.ptState || "—"}</p></div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Revisions</CardTitle>
          <CardDescription>The latest revision starting on or before a month is the one paid. Revisions used by approved payroll are locked.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-4 text-sm text-muted-foreground">No salary structure yet. Pay runs skip this employee until one is added.</p>
          ) : (
            <div className="space-y-3">
              {history.map(s => {
                const parts: [string, number][] = [
                  ["Basic", s.basic], ["DA", s.da], ["HRA", s.hra], ["Conveyance", s.conveyance], ["Special", s.specialAllowance],
                  ...s.otherAllowances.map(a => [a.name, a.amount] as [string, number]),
                ];
                return (
                  <div key={s._id} className="rounded-lg border p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">From {formatDay(s.effectiveFrom)}</span>
                        <span className="font-semibold tabular-nums">{formatINR(s.monthlyGross)}</span>
                        {s.pfApplicable && <Badge variant="outline">PF</Badge>}
                        {s.esiApplicable && <Badge variant="outline">ESI{s.esiIpNumber ? ` · ${s.esiIpNumber}` : ""}</Badge>}
                        {s.ptState && <Badge variant="outline">PT: {s.ptState}</Badge>}
                        {s.locked && <Badge variant="secondary" className="gap-1"><Lock className="h-3 w-3" /> In final payroll</Badge>}
                      </div>
                      {canManage && !s.locked && (
                        <div className="flex">
                          <Button variant="ghost" size="icon" aria-label="Edit revision" onClick={() => setDraft(fromStructure(s, true))}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Delete revision"
                            onClick={() => setConfirm({
                              title: `Delete the revision from ${formatDay(s.effectiveFrom)}?`,
                              description: "Months it covered fall back to the previous revision.",
                              confirmLabel: "Delete",
                              destructive: true,
                              action: async () => {
                                try {
                                  await payrollAPI.deleteStructure(s._id);
                                  toast.success("Revision deleted");
                                  await load();
                                } catch (error) {
                                  toast.error(errorMessage(error, "Could not delete the revision"));
                                }
                              },
                            })}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </div>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {parts.filter(([, v]) => v > 0).map(([k, v]) => `${k} ${formatINR(v)}`).join(" · ")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {s.remarks ? `${s.remarks} · ` : ""}Updated {formatDateTime(s.updatedAt)}{s.updatedBy ? ` by ${s.updatedBy.name}` : ""}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <StructureForm draft={draft} onClose={() => setDraft(null)} onSave={save} />
      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
    </div>
  );
}

export default function EmployeeStructuresPage() {
  return (
    <RequirePayrollView>
      <EmployeeStructuresView />
    </RequirePayrollView>
  );
}
