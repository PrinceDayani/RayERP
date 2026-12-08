"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import {
  ArrowLeft, Banknote, BookCheck, CheckCircle2, Download, Loader2, Pencil, RotateCcw, Save, Undo2, XCircle
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  errorMessage, formatDateTime, formatDay, formatINR, payrollAPI, saveBlob, type Settlement
} from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView, usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";
import { StatusBadge } from "@/components/hr/payroll/StatusBadge";
import { ConfirmDialog, PaymentDialog, ReasonDialog, type ConfirmState } from "@/components/hr/payroll/ActionDialogs";
import {
  SettlementInputsForm, SettlementStatementView, draftToSettlementInputs, settlementToDraft, type SettlementDraft
} from "@/components/hr/payroll/SettlementParts";
import { PAYROLL_BASE } from "@/components/hr/payroll/PayrollNav";

function SettlementDetail() {
  const { id } = useParams<{ id: string }>();
  const access = usePayrollAccess();
  const [settlement, setSettlement] = useState<Settlement | null>(null);
  const [editing, setEditing] = useState<SettlementDraft | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [reason, setReason] = useState<"reverse" | "cancel" | null>(null);
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    try {
      setSettlement(await payrollAPI.getSettlement(id));
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the settlement"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const act = async (key: string, work: () => Promise<unknown>, success: string) => {
    setBusy(key);
    try {
      await work();
      toast.success(success);
      await load();
      return true;
    } catch (error) {
      toast.error(errorMessage(error, "The action failed"));
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (!settlement) return <Skeleton className="h-96 w-full" />;

  const s = settlement;
  const selfPrepared = !!s.preparedBy && s.preparedBy._id === access.userId;
  const approveBlocked = selfPrepared && !access.isAdmin;
  const canCancel = (access.canRun || access.canApprove) && ["draft", "approved"].includes(s.status);

  const download = () => act("pdf", async () => {
    saveBlob(await payrollAPI.downloadSettlement(s._id), `FnF_${s.employeeSnapshot.employeeId}_${s.number}.pdf`);
  }, "Statement downloaded");

  const trail: [string, string | undefined, string | undefined][] = [
    ["Approved", s.approvedBy?.name, s.approvedAt],
    ["Posted", s.postedBy?.name, s.postedAt],
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <Link href={`${PAYROLL_BASE}/settlements`} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                <ArrowLeft className="h-3 w-3" /> Full and final settlements
              </Link>
              <CardTitle className="flex items-center gap-2 text-base">
                {s.number} · {s.employeeSnapshot.name} <StatusBadge status={s.status} />
              </CardTitle>
              <CardDescription>
                {s.employeeSnapshot.employeeId}{s.employeeSnapshot.designation ? ` · ${s.employeeSnapshot.designation}` : ""}
                {s.employeeSnapshot.department ? ` · ${s.employeeSnapshot.department}` : ""} · joined {formatDay(s.employeeSnapshot.dateOfJoining)} ·
                last working day {formatDay(s.lastWorkingDay)} · service {s.service.years}y {s.service.months}m {s.service.days}d
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={download}>
                {busy === "pdf" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Statement PDF
              </Button>
              {access.canRun && s.status === "draft" && !editing && (
                <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => setEditing(settlementToDraft(s))}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
              )}
              {access.canApprove && s.status === "draft" && !editing && (
                <Button size="sm" className="gap-1.5" disabled={!!busy || approveBlocked}
                  title={approveBlocked ? "You prepared this settlement; another approver must approve it" : undefined}
                  onClick={() => setConfirm({
                    title: `Approve ${s.number}?`,
                    description: `Net ${s.statement.netPayable >= 0 ? "payable" : "recoverable"}: ${formatINR(Math.abs(s.statement.netPayable))}.`,
                    confirmLabel: "Approve",
                    action: async () => { await act("approve", () => payrollAPI.approveSettlement(s._id), "Settlement approved"); },
                  })}>
                  <CheckCircle2 className="h-4 w-4" /> Approve
                </Button>
              )}
              {access.canApprove && s.status === "approved" && (
                <>
                  <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy}
                    onClick={() => act("reopen", () => payrollAPI.reopenSettlement(s._id), "Settlement reopened")}>
                    {busy === "reopen" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />} Reopen
                  </Button>
                  <Button size="sm" className="gap-1.5" disabled={!!busy}
                    onClick={() => setConfirm({
                      title: `Post ${s.number} to the ledger?`,
                      description: "Posts the settlement journal and recovers the listed advance balances.",
                      confirmLabel: "Post",
                      action: async () => { await act("post", () => payrollAPI.postSettlement(s._id), "Settlement posted"); },
                    })}>
                    <BookCheck className="h-4 w-4" /> Post
                  </Button>
                </>
              )}
              {access.canApprove && s.status === "posted" && (
                <>
                  <Button size="sm" variant="outline" className="gap-1.5" disabled={!!busy} onClick={() => setReason("reverse")}>
                    <Undo2 className="h-4 w-4" /> Reverse
                  </Button>
                  <Button size="sm" className="gap-1.5" disabled={!!busy} onClick={() => setPaying(true)}>
                    <Banknote className="h-4 w-4" /> Mark paid
                  </Button>
                </>
              )}
              {canCancel && !editing && (
                <Button size="sm" variant="ghost" className="gap-1.5 text-destructive" disabled={!!busy} onClick={() => setReason("cancel")}>
                  <XCircle className="h-4 w-4" /> Cancel
                </Button>
              )}
            </div>
          </div>
          {approveBlocked && s.status === "draft" && access.canApprove && (
            <p className="text-xs text-muted-foreground">You prepared this settlement, so another approver must approve it.</p>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {editing ? (
            <div className="space-y-4">
              <SettlementInputsForm draft={editing} onChange={setEditing} />
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setEditing(null)} disabled={busy === "save"}>Discard</Button>
                <Button className="gap-2" disabled={busy === "save"}
                  onClick={async () => {
                    const ok = await act("save", () => payrollAPI.updateSettlement(s._id, draftToSettlementInputs(editing)), "Statement recalculated");
                    if (ok) setEditing(null);
                  }}>
                  {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save and recalculate
                </Button>
              </div>
            </div>
          ) : (
            <SettlementStatementView settlement={s} />
          )}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
            <span>Monthly gross {formatINR(s.monthlyGross)}</span>
            <span>Created {formatDateTime(s.createdAt)}{s.createdBy ? ` by ${s.createdBy.name}` : ""}</span>
            {s.preparedBy && <span>Prepared by {s.preparedBy.name}</span>}
            {trail.filter(([, , at]) => at).map(([label, name, at]) => (
              <span key={label}>{label} {formatDateTime(at)}{name ? ` by ${name}` : ""}</span>
            ))}
            {s.journalEntry && <span>Journal {s.journalEntry.entryNumber}</span>}
            {s.paymentDate && <span>Paid on {formatDay(s.paymentDate)} · ref {s.bankReference}{s.paymentJournalEntry ? ` · ${s.paymentJournalEntry.entryNumber}` : ""}</span>}
            {s.status === "cancelled" && <span>Cancelled {formatDateTime(s.cancelledAt)}{s.cancelledBy ? ` by ${s.cancelledBy.name}` : ""}: {s.cancelReason}</span>}
            {s.inputs?.remarks && <span>Remarks: {s.inputs.remarks}</span>}
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog state={confirm} onClose={() => setConfirm(null)} />
      <ReasonDialog
        open={!!reason}
        title={reason === "reverse" ? `Reverse ${s.number}?` : `Cancel ${s.number}?`}
        description={reason === "reverse"
          ? "Posts a reversing journal and gives back the advance balances recovered. The settlement returns to draft."
          : "The settlement is closed without posting. A new one can then be prepared for the employee."}
        confirmLabel={reason === "reverse" ? "Reverse" : "Cancel settlement"}
        onClose={() => setReason(null)}
        onSubmit={async text => {
          const ok = reason === "reverse"
            ? await act("reverse", () => payrollAPI.reverseSettlement(s._id, text), "Settlement reversed")
            : await act("cancel", () => payrollAPI.cancelSettlement(s._id, text), "Settlement cancelled");
          if (ok) setReason(null);
        }}
      />
      <PaymentDialog
        open={paying}
        title={`Record payment of ${s.number}`}
        description={`Posts Dr Salaries Payable, Cr Bank for ${formatINR(Math.max(0, s.statement.netPayable))}.`}
        confirmLabel="Mark paid"
        onClose={() => setPaying(false)}
        onSubmit={async ({ date, bankReference }) => {
          const ok = await act("pay", () => payrollAPI.paySettlement(s._id, { paymentDate: date, bankReference }), "Payment recorded");
          if (ok) setPaying(false);
        }}
      />
    </div>
  );
}

export default function SettlementPage() {
  return (
    <RequirePayrollView>
      <SettlementDetail />
    </RequirePayrollView>
  );
}
