"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import {
  ArrowLeft, Banknote, BookCheck, Calculator, CheckCircle2, Loader2, RotateCcw, Trash2, Undo2
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  errorMessage, formatDateTime, formatDay, formatINR, payrollAPI, periodLabel, scopeLabel, type PayRun
} from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView, usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";
import { StatusBadge } from "@/components/hr/payroll/StatusBadge";
import { ConfirmDialog, PaymentDialog, ReasonDialog, type ConfirmState } from "@/components/hr/payroll/ActionDialogs";
import { RunInputsGrid } from "@/components/hr/payroll/RunInputsGrid";
import { ExportPanel } from "@/components/hr/payroll/ExportPanel";
import { PayslipDialog } from "@/components/hr/payroll/PayslipView";
import { PAYROLL_BASE } from "@/components/hr/payroll/PayrollNav";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function RunDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const access = usePayrollAccess();
  const [run, setRun] = useState<PayRun | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [gridKey, setGridKey] = useState(0);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [reversing, setReversing] = useState(false);
  const [paying, setPaying] = useState(false);
  const [openSlip, setOpenSlip] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRun(await payrollAPI.getRun(id));
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the pay run"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Actions return the run without populated names, so reload it for the audit trail.
  const act = async (key: string, work: () => Promise<unknown>, success: string) => {
    setBusy(key);
    try {
      await work();
      toast.success(success);
      await load();
      setGridKey(k => k + 1);
      return true;
    } catch (error) {
      toast.error(errorMessage(error, "The action failed"));
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (!run) return <Skeleton className="h-96 w-full" />;

  const t = run.totals;
  const employerPf = t.employerEpf + t.employerEps + t.employerEdli + t.employerPfAdmin;
  const selfPrepared = !!run.preparedBy && run.preparedBy._id === access.userId;
  const approveBlocked = selfPrepared && !access.isAdmin;
  const editable = run.status === "computed" && access.canRun;
  const spinner = (key: string) => busy === key && <Loader2 className="h-4 w-4 animate-spin" />;

  const trail: [string, string | undefined, string | undefined][] = [
    ["Created", run.createdBy?.name, run.createdAt],
    ["Prepared", run.preparedBy?.name, run.preparedAt],
    ["Approved", run.approvedBy?.name, run.approvedAt],
    ["Posted", run.postedBy?.name, run.postedAt],
    ["Paid", run.paidBy?.name, run.paidAt],
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <Link href={PAYROLL_BASE} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3 w-3" /> Pay runs
              </Link>
              <CardTitle className="flex items-center gap-2 text-base">
                {run.number} · {periodLabel(run.year, run.month)} <StatusBadge status={run.status} />
              </CardTitle>
              <CardDescription>{scopeLabel(run.scope)}{run.remarks ? ` · ${run.remarks}` : ""}</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {access.canRun && ["draft", "computed"].includes(run.status) && (
                <Button size="sm" variant={run.status === "draft" ? "default" : "outline"} className="gap-1.5" disabled={!!busy || dirty}
                  onClick={() => act("compute", () => payrollAPI.computeRun(run._id), "Pay run computed")}>
                  {spinner("compute") || <Calculator className="h-4 w-4" />}
                  {run.status === "draft" ? "Compute" : "Recompute"}
                </Button>
              )}
              {access.canApprove && run.status === "computed" && (
                <Button size="sm" className="gap-1.5" disabled={!!busy || dirty || approveBlocked}
                  title={approveBlocked ? "You prepared this run; another approver must approve it" : undefined}
                  onClick={() => setConfirm({
                    title: `Approve ${run.number}?`,
                    description: "Approval freezes the figures and locks attendance and leave for the month for these employees.",
                    confirmLabel: "Approve",
                    action: async () => { await act("approve", () => payrollAPI.approveRun(run._id), "Pay run approved"); },
                  })}>
                  <CheckCircle2 className="h-4 w-4" /> Approve
                </Button>
              )}
              {access.canApprove && run.status === "approved" && (
                <>
                  <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy}
                    onClick={() => act("reopen", () => payrollAPI.reopenRun(run._id), "Pay run reopened")}>
                    {spinner("reopen") || <RotateCcw className="h-4 w-4" />} Reopen
                  </Button>
                  <Button size="sm" className="gap-1.5" disabled={!!busy}
                    onClick={() => setConfirm({
                      title: `Post ${run.number} to the ledger?`,
                      description: `Posts the salary journal (gross ${formatINR(t.gross)}, net ${formatINR(t.net)}) and recovers advance instalments.`,
                      confirmLabel: "Post",
                      action: async () => { await act("post", () => payrollAPI.postRun(run._id), "Pay run posted"); },
                    })}>
                    <BookCheck className="h-4 w-4" /> Post
                  </Button>
                </>
              )}
              {access.canApprove && run.status === "posted" && (
                <>
                  <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => setReversing(true)}>
                    <Undo2 className="h-4 w-4" /> Reverse
                  </Button>
                  <Button size="sm" className="gap-1.5" disabled={!!busy} onClick={() => setPaying(true)}>
                    <Banknote className="h-4 w-4" /> Mark paid
                  </Button>
                </>
              )}
              {access.canRun && ["draft", "computed"].includes(run.status) && (
                <Button size="sm" variant="ghost" className="gap-1.5 text-destructive" disabled={!!busy}
                  onClick={() => setConfirm({
                    title: `Delete ${run.number}?`,
                    description: "The run and its payslips are removed. Nothing has been posted yet.",
                    confirmLabel: "Delete",
                    destructive: true,
                    action: async () => {
                      try {
                        await payrollAPI.deleteRun(run._id);
                        toast.success("Pay run deleted");
                        router.push(PAYROLL_BASE);
                      } catch (error) {
                        toast.error(errorMessage(error, "Could not delete the pay run"));
                      }
                    },
                  })}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              )}
            </div>
          </div>
          {approveBlocked && run.status === "computed" && access.canApprove && (
            <p className="text-xs text-muted-foreground">You prepared this run, so another approver must approve it.</p>
          )}
          {dirty && <p className="text-xs text-amber-700 dark:text-amber-400">Save or discard the edited lines before computing or approving.</p>}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label="Employees" value={String(t.employees)} sub={run.skipped?.length ? `${run.skipped.length} skipped` : undefined} />
            <Stat label="Gross earnings" value={formatINR(t.gross)} />
            <Stat label="Deductions" value={formatINR(t.deductions)} sub={`PF ${formatINR(t.pf)} · ESI ${formatINR(t.esi)}`} />
            <Stat label="Net pay" value={formatINR(t.net)} />
            <Stat label="Employer PF" value={formatINR(employerPf)} sub={`EPS ${formatINR(t.employerEps)}`} />
            <Stat label="Employer ESI" value={formatINR(t.employerEsi)} />
          </div>
          <p className="text-xs text-muted-foreground">
            PT {formatINR(t.pt)} · TDS {formatINR(t.tds)} · Advances {formatINR(t.advance)} · Other deductions {formatINR(t.otherDeductions)} ·
            EDLI {formatINR(t.employerEdli)} · PF admin {formatINR(t.employerPfAdmin)}
          </p>
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
            {trail.filter(([, , at]) => at).map(([label, name, at]) => (
              <span key={label}>{label} {formatDateTime(at)}{name ? ` by ${name}` : ""}</span>
            ))}
            {run.journalEntry && <span>Journal {run.journalEntry.entryNumber}</span>}
            {run.paymentDate && <span>Paid on {formatDay(run.paymentDate)} · ref {run.bankReference}{run.paymentJournalEntry ? ` · ${run.paymentJournalEntry.entryNumber}` : ""}</span>}
          </div>
          {run.reversals && run.reversals.length > 0 && (
            <div className="text-xs text-muted-foreground">
              {run.reversals.map((r, i) => (
                <p key={i}>Reversed {formatDateTime(r.at)}{r.by ? ` by ${r.by.name}` : ""}{r.journalEntry ? ` (${r.journalEntry.entryNumber})` : ""}: {r.reason}</p>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {run.skipped && run.skipped.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Not in this run ({run.skipped.length})</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y rounded-lg border text-sm">
              {run.skipped.map(s => (
                <li key={s.employee} className="flex flex-wrap justify-between gap-2 px-3 py-1.5">
                  <span>{s.name}</span>
                  <span className="text-xs text-muted-foreground">{s.reason}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Payslips</CardTitle>
          <CardDescription>
            Days come from approved attendance and leave; earnings are pro-rated by paid days over calendar days. Open a line for its payslip.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RunInputsGrid
            run={run}
            editable={editable}
            refreshKey={gridKey}
            onSaved={() => load()}
            onDirtyChange={setDirty}
            onOpen={setOpenSlip}
          />
        </CardContent>
      </Card>

      {access.canExport && ["posted", "paid"].includes(run.status) && <ExportPanel runId={run._id} />}

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <ReasonDialog
        open={reversing}
        title={`Reverse ${run.number}?`}
        description="Posts a reversing journal and gives back the advance instalments recovered. The run returns to computed for correction."
        confirmLabel="Reverse"
        onClose={() => setReversing(false)}
        onSubmit={async reason => {
          if (await act("reverse", () => payrollAPI.reverseRun(run._id, reason), "Pay run reversed")) setReversing(false);
        }}
      />
      <PaymentDialog
        open={paying}
        title={`Record payment of ${run.number}`}
        description={`Posts Dr Salaries Payable, Cr Bank for the net pay of ${formatINR(t.net)}.`}
        confirmLabel="Mark paid"
        onClose={() => setPaying(false)}
        onSubmit={async ({ date, bankReference }) => {
          if (await act("pay", () => payrollAPI.payRun(run._id, { paymentDate: date, bankReference }), "Payment recorded")) setPaying(false);
        }}
      />
      <PayslipDialog payslipId={openSlip} onClose={() => setOpenSlip(null)} />
    </div>
  );
}

export default function PayRunPage() {
  return (
    <RequirePayrollView>
      <RunDetail />
    </RequirePayrollView>
  );
}
