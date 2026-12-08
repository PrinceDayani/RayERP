"use client";

import { AlertTriangle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatINR, type NoticeType, type Settlement, type SettlementInputs } from "@/lib/api/hr/payrollAPI";

// Inputs held as typed text; converted with draftToSettlementInputs on save.
export interface SettlementDraft {
  lastWorkingDay: string;
  pendingSalaryDays: string;
  leaveEncashmentDays: string;
  noticeType: NoticeType;
  noticeDays: string;
  tds: string;
  otherEarnings: string;
  otherEarningsNote: string;
  otherDeductions: string;
  otherDeductionsNote: string;
  remarks: string;
}

const n = (v: string) => Number(v) || 0;
const text = (v?: number) => (v ? String(v) : "");

export const emptySettlementDraft = (lastWorkingDay: string): SettlementDraft => ({
  lastWorkingDay, pendingSalaryDays: "", leaveEncashmentDays: "", noticeType: "none", noticeDays: "", tds: "",
  otherEarnings: "", otherEarningsNote: "", otherDeductions: "", otherDeductionsNote: "", remarks: "",
});

export const settlementToDraft = (s: Settlement): SettlementDraft => ({
  lastWorkingDay: s.lastWorkingDay.slice(0, 10),
  pendingSalaryDays: text(s.inputs?.pendingSalaryDays),
  leaveEncashmentDays: text(s.inputs?.leaveEncashmentDays),
  noticeType: s.inputs?.noticeType || "none",
  noticeDays: text(s.inputs?.noticeDays),
  tds: text(s.inputs?.tds),
  otherEarnings: text(s.inputs?.otherEarnings),
  otherEarningsNote: s.inputs?.otherEarningsNote || "",
  otherDeductions: text(s.inputs?.otherDeductions),
  otherDeductionsNote: s.inputs?.otherDeductionsNote || "",
  remarks: s.inputs?.remarks || "",
});

export const draftToSettlementInputs = (d: SettlementDraft): SettlementInputs & { lastWorkingDay: string } => ({
  lastWorkingDay: d.lastWorkingDay,
  pendingSalaryDays: n(d.pendingSalaryDays),
  leaveEncashmentDays: n(d.leaveEncashmentDays),
  noticeType: d.noticeType,
  noticeDays: d.noticeType === "none" ? 0 : n(d.noticeDays),
  tds: n(d.tds),
  otherEarnings: n(d.otherEarnings),
  otherEarningsNote: d.otherEarningsNote.trim() || undefined,
  otherDeductions: n(d.otherDeductions),
  otherDeductionsNote: d.otherDeductionsNote.trim() || undefined,
  remarks: d.remarks.trim() || undefined,
});

function Field({ id, label, hint, value, onChange, type = "number", max }: {
  id: string; label: string; hint?: string; value: string; onChange: (v: string) => void; type?: string; max?: number;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type={type} min={type === "number" ? 0 : undefined} max={max} step={type === "number" ? "any" : undefined}
        value={value} onChange={e => onChange(e.target.value)} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** The manual parts of a settlement: days, notice, TDS and other items. */
export function SettlementInputsForm({ draft, onChange, lockDate = false }: {
  draft: SettlementDraft;
  onChange: (draft: SettlementDraft) => void;
  lockDate?: boolean;
}) {
  const set = (field: keyof SettlementDraft) => (value: string) => onChange({ ...draft, [field]: value });
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {!lockDate && <Field id="fnf-lwd" label="Last working day" type="date" value={draft.lastWorkingDay} onChange={set("lastWorkingDay")} />}
      <Field id="fnf-pending" label="Pending salary days" max={31} hint="Unpaid days of the final month (not in any pay run)" value={draft.pendingSalaryDays} onChange={set("pendingSalaryDays")} />
      <Field id="fnf-encash" label="Leave encashment days" max={400} value={draft.leaveEncashmentDays} onChange={set("leaveEncashmentDays")} />
      <div className="space-y-1.5">
        <Label>Notice period</Label>
        <Select value={draft.noticeType} onValueChange={v => onChange({ ...draft, noticeType: v as NoticeType })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Served / waived</SelectItem>
            <SelectItem value="recover">Short: recover from employee</SelectItem>
            <SelectItem value="pay">Pay in lieu to employee</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {draft.noticeType !== "none" && (
        <Field id="fnf-notice" label="Notice days" max={365} value={draft.noticeDays} onChange={set("noticeDays")} />
      )}
      <Field id="fnf-tds" label="TDS (₹)" value={draft.tds} onChange={set("tds")} />
      <Field id="fnf-other-earn" label="Other earnings (₹)" value={draft.otherEarnings} onChange={set("otherEarnings")} />
      <Field id="fnf-other-earn-note" label="Other earnings note" type="text" value={draft.otherEarningsNote} onChange={set("otherEarningsNote")} />
      <Field id="fnf-other-ded" label="Other deductions (₹)" value={draft.otherDeductions} onChange={set("otherDeductions")} />
      <Field id="fnf-other-ded-note" label="Other deductions note" type="text" value={draft.otherDeductionsNote} onChange={set("otherDeductionsNote")} />
      <div className="sm:col-span-2 lg:col-span-3">
        <Field id="fnf-remarks" label="Remarks" type="text" value={draft.remarks} onChange={set("remarks")} />
      </div>
    </div>
  );
}

type Line = [string, number, string?];

function Column({ title, lines, totalLabel, total }: { title: string; lines: Line[]; totalLabel: string; total: number }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="bg-muted/60 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="divide-y text-sm">
        {lines.map(([label, amount, basis]) => (
          <div key={label} className="flex justify-between gap-3 px-3 py-1.5">
            <div className="min-w-0">
              <p className="truncate">{label}</p>
              {basis && <p className="text-xs text-muted-foreground">{basis}</p>}
            </div>
            <span className="shrink-0 tabular-nums">{formatINR(amount)}</span>
          </div>
        ))}
        {lines.length === 0 && <p className="px-3 py-1.5 text-muted-foreground">None</p>}
      </div>
      <div className="flex justify-between border-t bg-muted/30 px-3 py-2 text-sm font-semibold">
        <span>{totalLabel}</span>
        <span className="tabular-nums">{formatINR(total)}</span>
      </div>
    </div>
  );
}

/** Dues, recoveries and the net payable of a settlement. */
export function SettlementStatementView({ settlement }: { settlement: Settlement }) {
  const st = settlement.statement;
  const ps = st.pendingSalary;
  const dues: Line[] = ([
    [`Salary for ${ps.days} of ${ps.calendarDays} day(s)`, ps.gross],
    [`Leave encashment, ${st.leaveEncashment.days} day(s)`, st.leaveEncashment.amount, `${formatINR(st.leaveEncashment.rate)} a day`],
    [`Gratuity, ${st.gratuity.years} year(s)`, st.gratuity.amount, st.gratuity.eligible ? `On basic + DA ${formatINR(st.gratuity.wage)}${st.gratuity.capped ? ", capped" : ""}` : "Not eligible"],
    [`Notice pay, ${st.noticePay.days} day(s)`, st.noticePay.type === "pay" ? st.noticePay.amount : 0, `${formatINR(st.noticePay.rate)} a day`],
    [settlement.inputs?.otherEarningsNote ? `Other: ${settlement.inputs.otherEarningsNote}` : "Other earnings", st.otherEarnings],
  ] as Line[]).filter(([label, amount], i) => i === 0 || amount > 0 || label.startsWith("Gratuity"));
  const recoveries: Line[] = ([
    ["Provident Fund", ps.pf],
    ["ESI", ps.esi],
    ["Professional Tax", ps.pt],
    ["Income Tax (TDS)", ps.tds],
    [`Notice shortfall, ${st.noticePay.days} day(s)`, st.noticePay.type === "recover" ? st.noticePay.amount : 0, `${formatINR(st.noticePay.rate)} a day`],
    ["Advance recovery", st.advanceRecovery.amount, st.advanceRecovery.items.map(i => `${i.number} ${formatINR(i.amount)}`).join(", ")],
    [settlement.inputs?.otherDeductionsNote ? `Other: ${settlement.inputs.otherDeductionsNote}` : "Other deductions", st.otherDeductions],
  ] as Line[]).filter(([, amount]) => amount > 0);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-2">
        <Column title="Dues" lines={dues} totalLabel="Total dues" total={st.totalEarnings} />
        <Column title="Recoveries" lines={recoveries} totalLabel="Total recoveries" total={st.totalDeductions} />
      </div>
      <div className="flex items-center justify-between rounded-lg border border-[#970E2C]/40 bg-[#970E2C]/5 px-4 py-3">
        <span className="font-semibold">{st.netPayable >= 0 ? "Net payable to employee" : "Net recoverable from employee"}</span>
        <span className="text-lg font-bold tabular-nums text-[#970E2C] dark:text-[#ef6b88]">{formatINR(Math.abs(st.netPayable))}</span>
      </div>
      {settlement.notes && settlement.notes.length > 0 && (
        <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-400">
          {settlement.notes.map(note => (
            <li key={note} className="flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{note}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
