"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Banknote, Loader2, Pencil, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  employeeName, errorMessage, formatDateTime, formatDay, formatINR, payrollAPI, periodLabel,
  type AdvanceInput, type PayrollEmployee, type SalaryAdvance
} from "@/lib/api/hr/payrollAPI";
import { EmployeePicker } from "./EmployeePicker";
import { StatusBadge } from "./StatusBadge";
import { PaymentDialog, ReasonDialog } from "./ActionDialogs";
import { usePayrollAccess } from "./PayrollAccess";

export interface AdvanceDraft {
  id?: string;
  employee: PayrollEmployee | null;
  employeeLabel?: string;
  type: "advance" | "loan";
  amount: string;
  purpose: string;
  mode: "amount" | "count";
  instalmentAmount: string;
  instalments: string;
  recoveryStart: string;
}

const nextMonth = () => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + 1);
  return d.toLocaleDateString("en-CA").slice(0, 7);
};

export const newAdvanceDraft = (): AdvanceDraft => ({
  employee: null, type: "advance", amount: "", purpose: "", mode: "amount", instalmentAmount: "", instalments: "", recoveryStart: nextMonth(),
});

export const advanceToDraft = (a: SalaryAdvance): AdvanceDraft => ({
  id: a._id,
  employee: null,
  employeeLabel: `${employeeName(a.employee)} (${a.employee?.employeeId || ""})`,
  type: a.type,
  amount: String(a.amount),
  purpose: a.purpose || "",
  mode: "amount",
  instalmentAmount: String(a.instalmentAmount),
  instalments: String(a.instalments),
  recoveryStart: `${a.recoveryStartYear}-${String(a.recoveryStartMonth).padStart(2, "0")}`,
});

/** Record or edit a pending advance or loan. */
export function AdvanceFormDialog({ draft, onClose, onSaved }: { draft: AdvanceDraft | null; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<AdvanceDraft | null>(draft);
  const [saving, setSaving] = useState(false);
  useEffect(() => setForm(draft), [draft]);

  const amount = Number(form?.amount) || 0;
  const plan = !form || !amount ? "" : form.mode === "amount"
    ? (Number(form.instalmentAmount) > 0 ? `${Math.ceil(amount / Number(form.instalmentAmount) - 0.0001)} instalment(s)` : "")
    : (Number(form.instalments) > 0 ? `${formatINR(Math.ceil(amount / Number(form.instalments)))} a month` : "");

  const save = async () => {
    if (!form) return;
    const [year, month] = form.recoveryStart.split("-").map(Number);
    const input: AdvanceInput = {
      type: form.type,
      amount,
      purpose: form.purpose.trim() || undefined,
      instalmentAmount: form.mode === "amount" ? Number(form.instalmentAmount) : undefined,
      instalments: form.mode === "count" ? Number(form.instalments) : undefined,
      recoveryStartYear: year,
      recoveryStartMonth: month,
    };
    setSaving(true);
    try {
      if (form.id) await payrollAPI.updateAdvance(form.id, input);
      else await payrollAPI.createAdvance({ ...input, employee: form.employee!._id });
      toast.success(form.id ? "Advance updated" : "Advance recorded; it is recovered once disbursed");
      onSaved();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the advance"));
    } finally {
      setSaving(false);
    }
  };

  const ready = !!form && (form.id || form.employee) && amount > 0 && /^\d{4}-\d{2}$/.test(form.recoveryStart)
    && (form.mode === "amount" ? Number(form.instalmentAmount) > 0 : Number(form.instalments) > 0);

  return (
    <Dialog open={!!draft} onOpenChange={o => !o && !saving && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{draft?.id ? "Edit advance" : "New salary advance or loan"}</DialogTitle>
          <DialogDescription>Instalments are deducted in each posted pay run from the recovery month, out of what is left after statutory deductions.</DialogDescription>
        </DialogHeader>
        {form && (
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Employee</Label>
              {form.id
                ? <p className="rounded-md border px-3 py-2 text-sm">{form.employeeLabel}</p>
                : <EmployeePicker value={form.employee} onChange={employee => setForm({ ...form, employee })} />}
            </div>
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={form.type} onValueChange={v => setForm({ ...form, type: v as AdvanceDraft["type"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="advance">Salary advance</SelectItem>
                  <SelectItem value="loan">Loan</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="advance-amount">Amount (₹)</Label>
              <Input id="advance-amount" type="number" min={1} step="any" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Recover by</Label>
              <Select value={form.mode} onValueChange={v => setForm({ ...form, mode: v as AdvanceDraft["mode"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="amount">Monthly instalment</SelectItem>
                  <SelectItem value="count">Number of instalments</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              {form.mode === "amount" ? (
                <>
                  <Label htmlFor="advance-instalment">Instalment (₹ a month)</Label>
                  <Input id="advance-instalment" type="number" min={1} step="any" value={form.instalmentAmount}
                    onChange={e => setForm({ ...form, instalmentAmount: e.target.value })} />
                </>
              ) : (
                <>
                  <Label htmlFor="advance-count">Instalments</Label>
                  <Input id="advance-count" type="number" min={1} max={120} step={1} value={form.instalments}
                    onChange={e => setForm({ ...form, instalments: e.target.value })} />
                </>
              )}
              {plan && <p className="text-xs text-muted-foreground">{plan}</p>}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="advance-start">Recovery starts</Label>
              <Input id="advance-start" type="month" value={form.recoveryStart} onChange={e => setForm({ ...form, recoveryStart: e.target.value })} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="advance-purpose">Purpose</Label>
              <Input id="advance-purpose" maxLength={300} value={form.purpose} onChange={e => setForm({ ...form, purpose: e.target.value })} />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !ready} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One advance: figures, recovery schedule and history, with disburse, edit and cancel. */
export function AdvanceDetailDialog({ advanceId, onClose, onChanged, onEdit }: {
  advanceId: string | null;
  onClose: () => void;
  onChanged: () => void;
  onEdit: (advance: SalaryAdvance) => void;
}) {
  const access = usePayrollAccess();
  const [advance, setAdvance] = useState<SalaryAdvance | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [disbursing, setDisbursing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!advanceId) return;
    let live = true;
    setAdvance(null);
    setFailed(null);
    payrollAPI.getAdvance(advanceId)
      .then(a => live && setAdvance(a))
      .catch(error => live && setFailed(errorMessage(error, "Could not load the advance")));
    return () => { live = false; };
  }, [advanceId, reloadKey]);

  const afterChange = () => {
    setReloadKey(k => k + 1);
    onChanged();
  };

  const selfCreated = !!advance?.createdBy && advance.createdBy._id === access.userId;
  const disburseBlocked = selfCreated && !access.isAdmin;

  return (
    <Dialog open={!!advanceId} onOpenChange={o => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {advance ? `${advance.number} · ${employeeName(advance.employee)}` : "Advance"}
            {advance && <StatusBadge status={advance.status} />}
          </DialogTitle>
          {advance && (
            <DialogDescription>
              {advance.type === "loan" ? "Loan" : "Salary advance"}{advance.purpose ? ` for ${advance.purpose}` : ""} · recorded {formatDateTime(advance.createdAt)}
              {advance.createdBy ? ` by ${advance.createdBy.name}` : ""}
            </DialogDescription>
          )}
        </DialogHeader>
        {failed ? <p className="py-6 text-sm text-destructive">{failed}</p> : !advance ? <Skeleton className="h-64 w-full" /> : (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><p className="text-xs text-muted-foreground">Amount</p><p className="font-semibold tabular-nums">{formatINR(advance.amount)}</p></div>
              <div><p className="text-xs text-muted-foreground">Recovered</p><p className="font-semibold tabular-nums">{formatINR(advance.recoveredAmount)}</p></div>
              <div><p className="text-xs text-muted-foreground">Balance</p><p className="font-semibold tabular-nums">{formatINR(advance.balance)}</p></div>
              <div><p className="text-xs text-muted-foreground">Instalment</p><p className="font-semibold tabular-nums">{formatINR(advance.instalmentAmount)} × {advance.instalments}</p></div>
            </div>
            <p className="text-xs text-muted-foreground">
              Recovery from {periodLabel(advance.recoveryStartYear, advance.recoveryStartMonth)}
              {advance.disbursementDate ? ` · disbursed ${formatDay(advance.disbursementDate)} (ref ${advance.bankReference})` : ""}
              {advance.disbursedBy ? ` by ${advance.disbursedBy.name}` : ""}
              {advance.journalEntry ? ` · journal ${advance.journalEntry.entryNumber}` : ""}
            </p>
            {advance.status === "cancelled" && (
              <p className="text-xs text-muted-foreground">
                Cancelled {formatDateTime(advance.cancelledAt)}{advance.cancelledBy ? ` by ${advance.cancelledBy.name}` : ""}: {advance.cancelReason}
                {advance.reversalJournalEntry ? ` · reversal ${advance.reversalJournalEntry.entryNumber}` : ""}
              </p>
            )}

            {(advance.recoveries?.length || 0) > 0 && (
              <div>
                <p className="mb-1 font-medium">Recovered</p>
                <ul className="divide-y rounded-lg border">
                  {advance.recoveries!.map((r, i) => (
                    <li key={i} className="flex justify-between gap-2 px-3 py-1.5">
                      <span>{periodLabel(r.year, r.month)} · {r.source === "payroll" ? `pay run ${r.run?.number || ""}` : `settlement ${r.settlement?.number || ""}`}</span>
                      <span className="tabular-nums">{formatINR(r.amount)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {(advance.schedule?.length || 0) > 0 && (
              <div>
                <p className="mb-1 font-medium">Schedule ahead</p>
                <ul className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg border p-3 sm:grid-cols-3">
                  {advance.schedule!.map(s => (
                    <li key={`${s.year}-${s.month}`} className="flex justify-between gap-2">
                      <span className="text-muted-foreground">{periodLabel(s.year, s.month)}</span>
                      <span className="tabular-nums">{formatINR(s.amount)}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">An instalment is reduced when the month&apos;s pay cannot cover it; the balance moves on.</p>
              </div>
            )}
          </div>
        )}
        {advance && (
          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-2">
              {access.canApprove && ["pending", "active"].includes(advance.status) && advance.recoveredAmount === 0 && (
                <Button variant="outline" className="gap-1.5 text-destructive" onClick={() => setCancelling(true)}>
                  <XCircle className="h-4 w-4" /> Cancel advance
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              {access.canRun && advance.status === "pending" && (
                <Button variant="outline" className="gap-1.5" onClick={() => onEdit(advance)}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
              )}
              {access.canApprove && advance.status === "pending" && (
                <Button className="gap-1.5" disabled={disburseBlocked} onClick={() => setDisbursing(true)}
                  title={disburseBlocked ? "You recorded this advance; another approver must disburse it" : undefined}>
                  <Banknote className="h-4 w-4" /> Disburse
                </Button>
              )}
            </div>
          </DialogFooter>
        )}
        {advance && disburseBlocked && advance.status === "pending" && access.canApprove && (
          <p className="text-xs text-muted-foreground">You recorded this advance, so another approver must disburse it.</p>
        )}

        <PaymentDialog
          open={disbursing}
          title={`Disburse ${advance?.number || ""}`}
          description={`Posts Dr Salary Advances, Cr Bank for ${formatINR(advance?.amount)}. Recovery starts in the pay runs from the recovery month.`}
          dateLabel="Disbursement date"
          confirmLabel="Disburse"
          onClose={() => setDisbursing(false)}
          onSubmit={async ({ date, bankReference }) => {
            try {
              await payrollAPI.disburseAdvance(advance!._id, { disbursementDate: date, bankReference });
              toast.success("Advance disbursed");
              setDisbursing(false);
              afterChange();
            } catch (error) {
              toast.error(errorMessage(error, "Could not disburse the advance"));
            }
          }}
        />
        <ReasonDialog
          open={cancelling}
          title={`Cancel ${advance?.number || ""}?`}
          description={advance?.status === "active" ? "The disbursement journal is reversed." : "Nothing has been paid out yet."}
          confirmLabel="Cancel advance"
          onClose={() => setCancelling(false)}
          onSubmit={async reason => {
            try {
              await payrollAPI.cancelAdvance(advance!._id, reason);
              toast.success("Advance cancelled");
              setCancelling(false);
              afterChange();
            } catch (error) {
              toast.error(errorMessage(error, "Could not cancel the advance"));
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
