"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorMessage, formatDay, formatINR, payrollAPI, periodLabel, saveBlob, type Payslip } from "@/lib/api/hr/payrollAPI";
import { StatusBadge } from "./StatusBadge";

type Line = [string, number];

function AmountTable({ title, lines, totalLabel, total }: { title: string; lines: Line[]; totalLabel: string; total: number }) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="flex justify-between bg-muted/60 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <span>{title}</span>
        <span>Amount</span>
      </div>
      <div className="divide-y text-sm">
        {lines.map(([label, amount]) => (
          <div key={label} className="flex justify-between gap-3 px-3 py-1.5">
            <span className="truncate">{label}</span>
            <span className="tabular-nums">{formatINR(amount)}</span>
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

/** One payslip: employee details, days, earnings, deductions, net pay and employer contributions. */
export function PayslipView({ slip }: { slip: Payslip }) {
  const e = slip.employeeSnapshot;
  const ea = slip.earnings;
  const de = slip.deductions;
  const d = slip.days;
  const earnings: Line[] = ([
    ["Basic", ea.basic],
    ["Dearness Allowance", ea.da],
    ["House Rent Allowance", ea.hra],
    ["Conveyance", ea.conveyance],
    ["Special Allowance", ea.specialAllowance],
    ...(ea.otherAllowances || []).map(a => [a.name, a.amount] as Line),
    ["Overtime", ea.overtime],
    ["Arrears", ea.arrears],
    ["Other Earnings", ea.otherEarnings],
  ] as Line[]).filter(([, amount], i) => i === 0 || amount > 0);
  const deductions: Line[] = ([
    ["Provident Fund", de.pf],
    ["ESI", de.esi],
    ["Professional Tax", de.pt],
    ["Income Tax (TDS)", de.tds],
    ["Advance Recovery", de.advance],
    ["Other Deductions", de.other],
  ] as Line[]).filter(([, amount]) => amount > 0);
  const days: [string, number][] = [
    ["Calendar", d.calendarDays],
    ["Working", d.workingDays],
    ["Present", d.presentDays],
    ["Paid leave", d.paidLeaveDays],
    ["LOP", d.lopDays],
    ["Paid days", d.payableDays],
  ];
  const details: [string, string][] = [
    ["Employee ID", e.employeeId],
    ["Department", e.department || "—"],
    ["Designation", e.designation || "—"],
    ["Location", e.location || "—"],
    ["Date of joining", formatDay(e.dateOfJoining)],
    ["UAN", e.uan || "—"],
    ["ESI IP No.", e.esiIpNumber || "—"],
    ["Bank", e.bankName ? `${e.bankName}${e.accountLast4 ? ` · XXXX${e.accountLast4}` : ""}` : "—"],
  ];
  const em = slip.employer;
  const employerTotal = em.epf + em.eps + em.edli + em.pfAdmin + em.esi;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-lg font-semibold">{e.name}</p>
          <p className="text-sm text-muted-foreground">{periodLabel(slip.year, slip.month)} · {slip.runNumber}</p>
        </div>
        <StatusBadge status={slip.status} />
      </div>

      <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-4">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="truncate font-medium">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 sm:grid-cols-6">
        {days.map(([label, value]) => (
          <div key={label} className="text-center">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <AmountTable title="Earnings" lines={earnings} totalLabel="Gross earnings" total={slip.grossEarnings} />
        <AmountTable title="Deductions" lines={deductions} totalLabel="Total deductions" total={slip.totalDeductions} />
      </div>

      <div className="flex items-center justify-between rounded-lg border border-[#970E2C]/40 bg-[#970E2C]/5 px-4 py-3">
        <span className="font-semibold">Net pay</span>
        <span className="text-lg font-bold tabular-nums text-[#970E2C] dark:text-[#ef6b88]">{formatINR(slip.netPay)}</span>
      </div>

      {employerTotal > 0 && (
        <p className="text-xs text-muted-foreground">
          Employer contributions (not part of net pay): EPF {formatINR(em.epf)} · EPS {formatINR(em.eps)} · EDLI and admin {formatINR(em.edli + em.pfAdmin)} · ESI {formatINR(em.esi)}
        </p>
      )}
      {slip.inputs?.note && <p className="text-xs text-muted-foreground">Note: {slip.inputs.note}</p>}
      {slip.notes?.length > 0 && (
        <ul className="space-y-1 text-xs text-amber-700 dark:text-amber-400">
          {slip.notes.map(n => (
            <li key={n} className="flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Loads and shows a payslip with a PDF download; `mine` reads the caller's own slips. */
export function PayslipDialog({ payslipId, mine = false, onClose }: { payslipId: string | null; mine?: boolean; onClose: () => void }) {
  const [slip, setSlip] = useState<Payslip | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!payslipId) return;
    let live = true;
    setSlip(null);
    setFailed(null);
    (mine ? payrollAPI.getMyPayslip(payslipId) : payrollAPI.getPayslip(payslipId))
      .then(s => live && setSlip(s))
      .catch(error => live && setFailed(errorMessage(error, "Could not load the payslip")));
    return () => { live = false; };
  }, [payslipId, mine]);

  const download = async () => {
    if (!slip) return;
    setDownloading(true);
    try {
      const pdf = await (mine ? payrollAPI.downloadMyPayslip(slip._id) : payrollAPI.downloadPayslip(slip._id));
      saveBlob(pdf, `Payslip_${slip.employeeSnapshot.employeeId}_${slip.year}-${String(slip.month).padStart(2, "0")}.pdf`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not download the payslip"));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open={!!payslipId} onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between gap-3 pr-6">
            Payslip
            <Button size="sm" variant="outline" className="gap-1.5" disabled={!slip || downloading} onClick={download}>
              {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              PDF
            </Button>
          </DialogTitle>
        </DialogHeader>
        {failed ? <p className="py-6 text-sm text-destructive">{failed}</p> : slip ? <PayslipView slip={slip} /> : <Skeleton className="h-96 w-full" />}
      </DialogContent>
    </Dialog>
  );
}
