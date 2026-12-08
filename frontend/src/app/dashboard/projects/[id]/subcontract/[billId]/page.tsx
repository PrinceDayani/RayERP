"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, BadgeCheck, Banknote, Printer, RefreshCw, Send, Trash2, Undo2, XCircle } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, LoadingRows, Panel, StatusPill, Td, Th, Tr } from "@/components/projects/ui/primitives";
import { contractsAPI, contractsError, type DeducteeType, type PaymentMethod, type SubBill } from "@/lib/api/contractsAPI";
import { ContractsHeader } from "@/components/contracts/ContractsHeader";
import { ReasonDialog } from "@/components/contracts/ReasonDialog";
import { AmountLinesEditor, fromAmountDrafts, toAmountDrafts, type AmountLineDraft } from "@/components/contracts/AmountLinesEditor";
import { TotalsTable, type TotalsRow } from "@/components/contracts/TotalsTable";
import { printSubBill } from "@/components/contracts/billPrint";
import {
  INDIAN_STATE_OPTIONS, PAYMENT_METHOD_LABELS, formatDate, formatINR, formatQty, refId, refName, stateLabel, toDayInput, todayLocal
} from "@/components/contracts/format";
import { useAction, useContractsPermissions, useLoad } from "@/components/contracts/useContracts";

interface DraftForm {
  periodFrom: string;
  periodTo: string;
  billDate: string;
  invoiceNumber: string;
  invoiceDate: string;
  remarks: string;
  retentionPercent: string;
  deducteeType: DeducteeType;
  tdsPercent: string;
  materialRecovery: string;
  materialRecoveryNote: string;
  advanceRecovery: string;
  penalties: AmountLineDraft[];
  others: AmountLineDraft[];
  registered: boolean;
  gstRate: string;
  gstType: "auto" | "INTRA" | "INTER";
  gstin: string;
  state: string;
}

const toForm = (bill: SubBill): DraftForm => ({
  periodFrom: toDayInput(bill.periodFrom),
  periodTo: toDayInput(bill.periodTo),
  billDate: toDayInput(bill.billDate),
  invoiceNumber: bill.subcontractorInvoiceNumber ?? "",
  invoiceDate: toDayInput(bill.subcontractorInvoiceDate),
  remarks: bill.remarks ?? "",
  retentionPercent: String(bill.deductions.retentionPercent),
  deducteeType: bill.deductions.deducteeType,
  tdsPercent: String(bill.deductions.tdsPercent),
  materialRecovery: String(bill.deductions.materialRecovery || ""),
  materialRecoveryNote: bill.deductions.materialRecoveryNote ?? "",
  advanceRecovery: String(bill.deductions.advanceRecovery || ""),
  penalties: toAmountDrafts(bill.deductions.penalties),
  others: toAmountDrafts(bill.deductions.others),
  registered: bill.gst.registered,
  gstRate: String(bill.gst.rate),
  gstType: "auto",
  gstin: bill.gst.subcontractorGstin ?? "",
  state: bill.gst.subcontractorStateCode ?? "",
});

export default function SubBillPage() {
  const params = useParams();
  const projectId = params.id as string;
  const billId = params.billId as string;
  const router = useRouter();
  const perms = useContractsPermissions();
  const { data: bill, reload } = useLoad(() => contractsAPI.getSubBill(billId), billId, "Could not load the bill", null as SubBill | null);
  const { busy, run } = useAction();

  const [form, setForm] = useState<DraftForm | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [paying, setPaying] = useState(false);
  const [payment, setPayment] = useState({ date: todayLocal(), amount: "", method: "bank-transfer" as PaymentMethod, reference: "" });
  const [returning, setReturning] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (bill) setForm(toForm(bill));
  }, [bill]);

  if (!bill || !form) return <div className="p-6"><LoadingRows rows={6} /></div>;

  const projectName = refName(bill.project) || "Project";
  const isDraft = bill.status === "draft";
  const editable = isDraft && perms.canManageSub;
  const ownSubmission = refId(bill.submittedBy) === perms.userId;
  const due = bill.totals.netPayable - bill.paidAmount;
  const name = bill.billNumber || `Draft bill ${bill.sequence}`;
  const set = (patch: Partial<DraftForm>) => setForm(f => (f ? { ...f, ...patch } : f));
  const t = bill.totals;
  const rows: TotalsRow[] = [
    ["Gross value this bill", t.gross, true],
    ...(bill.gst.registered
      ? bill.gst.type === "INTRA"
        ? [[`Input CGST @ ${bill.gst.rate / 2}%`, t.cgst], [`Input SGST @ ${bill.gst.rate / 2}%`, t.sgst]] as TotalsRow[]
        : [[`Input IGST @ ${bill.gst.rate}%`, t.igst]] as TotalsRow[]
      : []),
    [`Retention @ ${bill.deductions.retentionPercent}%`, -t.retention],
    [`TDS u/s 194C @ ${bill.deductions.tdsPercent}%`, -t.tds],
    ["Material issued, recovered", -t.materialRecovery],
    ["Advance recovery", -t.advanceRecovery],
    ["Penalties", -t.penalties],
    ["Other deductions", -t.otherDeductions],
    ["Net payable", t.netPayable, true],
  ];

  const save = (refreshOnly = false) => run(async () => {
    const updated = await contractsAPI.updateSubBill(bill._id, refreshOnly ? {} : {
      periodFrom: form.periodFrom,
      periodTo: form.periodTo,
      billDate: form.billDate,
      subcontractorInvoiceNumber: form.invoiceNumber.trim(),
      subcontractorInvoiceDate: form.invoiceDate,
      remarks: form.remarks,
      deductions: {
        retentionPercent: Number(form.retentionPercent || 0),
        deducteeType: form.deducteeType,
        tdsPercent: Number(form.tdsPercent || 0),
        materialRecovery: Number(form.materialRecovery || 0),
        materialRecoveryNote: form.materialRecoveryNote.trim(),
        advanceRecovery: Number(form.advanceRecovery || 0),
        penalties: fromAmountDrafts(form.penalties),
        others: fromAmountDrafts(form.others),
      },
      gst: {
        registered: form.registered,
        rate: Number(form.gstRate || 0),
        type: form.gstType === "auto" ? undefined : form.gstType,
        subcontractorGstin: form.gstin.trim().toUpperCase(),
        subcontractorState: form.state,
      },
    });
    setWarnings(updated.warnings ?? []);
  }, refreshOnly ? "Bill refreshed from the latest verified measurements" : "Bill saved and recalculated", "Could not save the bill").then(ok => ok && reload());

  const print = async () => {
    try {
      const annexure = await contractsAPI.subBillAnnexure(bill._id);
      if (!printSubBill(bill, annexure, projectName)) toast.error("Allow pop-ups to print the bill");
    } catch (error) {
      toast.error(contractsError(error, "Could not load the measurement annexure"));
    }
  };

  return (
    <div className="min-h-full bg-background">
      <ContractsHeader
        projectId={projectId}
        projectName={projectName}
        current="subcontract"
        title={<span className="flex items-center gap-2">{name} <StatusPill status={bill.status} /></span>}
        description={`${bill.subcontractorName} · ${refName(bill.workOrder, "woNumber")} · period ${formatDate(bill.periodFrom)} to ${formatDate(bill.periodTo)}`}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => router.push(`/dashboard/projects/${projectId}/subcontract`)}>All bills</Button>
            <Button variant="outline" size="sm" className="gap-1" onClick={print}><Printer className="h-4 w-4" /> Print</Button>
            {editable && (
              <>
                <Button variant="outline" size="sm" className="gap-1 text-rose-600" disabled={busy}
                  onClick={() => run(() => contractsAPI.deleteSubBill(bill._id), "Draft deleted", "Could not delete the draft").then(ok => ok && router.push(`/dashboard/projects/${projectId}/subcontract`))}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
                <Button variant="outline" size="sm" className="gap-1" disabled={busy} onClick={() => save(true)}><RefreshCw className="h-4 w-4" /> Refresh lines</Button>
                <Button size="sm" className="gap-1" disabled={busy}
                  onClick={() => run(() => contractsAPI.submitSubBill(bill._id), "Bill submitted; its measurements are now billed", "Could not submit the bill").then(ok => ok && reload())}>
                  <Send className="h-4 w-4" /> Submit
                </Button>
              </>
            )}
            {bill.status === "submitted" && perms.canApproveSub && (
              <>
                <Button variant="outline" size="sm" className="gap-1" disabled={busy} onClick={() => setReturning(true)}><Undo2 className="h-4 w-4" /> Return</Button>
                {(!ownSubmission || perms.isAdmin) && (
                  <Button size="sm" className="gap-1" disabled={busy}
                    onClick={() => run(() => contractsAPI.approveSubBill(bill._id), "Bill approved and posted", "Could not approve the bill").then(ok => ok && reload())}>
                    <BadgeCheck className="h-4 w-4" /> Approve
                  </Button>
                )}
              </>
            )}
            {bill.status === "approved" && perms.canApproveSub && (
              <Button size="sm" className="gap-1" disabled={busy}
                onClick={() => { setPayment({ date: todayLocal(), amount: due.toFixed(2), method: "bank-transfer", reference: "" }); setPaying(true); }}>
                <Banknote className="h-4 w-4" /> Record payment
              </Button>
            )}
            {((bill.status === "submitted" && (perms.canManageSub || perms.canApproveSub)) || (bill.status === "approved" && perms.canApproveSub && bill.paidAmount === 0)) && (
              <Button variant="outline" size="sm" className="gap-1 text-rose-600" disabled={busy} onClick={() => setCancelling(true)}><XCircle className="h-4 w-4" /> Cancel bill</Button>
            )}
          </>
        }
      />

      <div className="space-y-4 p-6">
        {bill.returnReason && isDraft && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">Returned for correction: {bill.returnReason}</p>
        )}
        {bill.status === "submitted" && ownSubmission && !perms.isAdmin && perms.canApproveSub && (
          <p className="text-xs text-muted-foreground">You submitted this bill, so someone else must approve it.</p>
        )}
        {warnings.map(warning => (
          <p key={warning} className="flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{warning}</p>
        ))}

        <Panel title="Abstract" description="Quantities up to the previous bill, in this bill, and cumulative, at work-order rates.">
          {bill.lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">No verified, unbilled subcontract measurements in this period yet. Verify measurements, then refresh the lines.</p>
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <Th>Item</Th><Th>Unit</Th><Th align="right">Rate</Th><Th align="right">WO qty</Th>
                  <Th align="right">Prev. qty</Th><Th align="right">This qty</Th><Th align="right">Cum. qty</Th>
                  <Th align="right">This amount</Th><Th align="right">Cum. amount</Th>
                </tr>
              </thead>
              <tbody>
                {bill.lines.map(line => (
                  <Tr key={line.woItemId}>
                    <Td className="max-w-xs">{line.description}</Td>
                    <Td>{line.unit}</Td>
                    <Td align="right">{formatINR(line.rate)}</Td>
                    <Td align="right">{formatQty(line.contractQty)}</Td>
                    <Td align="right">{formatQty(line.previousQty)}</Td>
                    <Td align="right" className="font-medium">{formatQty(line.thisQty)}</Td>
                    <Td align="right" className={line.cumulativeQty > line.contractQty ? "text-amber-700 dark:text-amber-400" : ""}>{formatQty(line.cumulativeQty)}</Td>
                    <Td align="right" className="font-medium">{formatINR(line.thisAmount)}</Td>
                    <Td align="right">{formatINR(line.cumulativeAmount)}</Td>
                  </Tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title={isDraft ? "Deductions and GST" : "Terms of this bill"}
            description={isDraft ? `Advance outstanding on this work order: ${formatINR(bill.advanceOutstanding)}. Saving recalculates the bill.` : undefined}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <div className="space-y-1"><Label className="text-xs">Period from</Label>
                  <Input type="date" disabled={!editable} max={form.periodTo || todayLocal()} value={form.periodFrom} onChange={e => set({ periodFrom: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Period to</Label>
                  <Input type="date" disabled={!editable} min={form.periodFrom} max={todayLocal()} value={form.periodTo} onChange={e => set({ periodTo: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Bill date</Label>
                  <Input type="date" disabled={!editable} max={todayLocal()} value={form.billDate} onChange={e => set({ billDate: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Their invoice no.</Label>
                  <Input maxLength={60} disabled={!editable} value={form.invoiceNumber} onChange={e => set({ invoiceNumber: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Their invoice date</Label>
                  <Input type="date" disabled={!editable} max={todayLocal()} value={form.invoiceDate} onChange={e => set({ invoiceDate: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Retention %</Label>
                  <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.retentionPercent} onChange={e => set({ retentionPercent: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Deductee (194C)</Label>
                  <Select value={form.deducteeType} disabled={!editable}
                    onValueChange={value => set({ deducteeType: value as DeducteeType, tdsPercent: value === "individual_huf" ? "1" : "2" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="individual_huf">Individual or HUF (1%)</SelectItem>
                      <SelectItem value="other">Firm or company (2%)</SelectItem>
                    </SelectContent>
                  </Select></div>
                <div className="space-y-1"><Label className="text-xs">TDS %</Label>
                  <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.tdsPercent} onChange={e => set({ tdsPercent: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Advance recovery</Label>
                  <Input type="number" min="0" step="0.01" disabled={!editable} value={form.advanceRecovery} onChange={e => set({ advanceRecovery: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Material issued, recoverable</Label>
                  <Input type="number" min="0" step="0.01" disabled={!editable} value={form.materialRecovery} onChange={e => set({ materialRecovery: e.target.value })} /></div>
                <div className="space-y-1 md:col-span-2"><Label className="text-xs">Material note</Label>
                  <Input maxLength={300} disabled={!editable} placeholder="e.g. cement and steel issued per store issues" value={form.materialRecoveryNote} onChange={e => set({ materialRecoveryNote: e.target.value })} /></div>
              </div>
              <AmountLinesEditor label="Penalties" lines={form.penalties} disabled={!editable} onChange={penalties => set({ penalties })} />
              <AmountLinesEditor label="Other deductions" lines={form.others} disabled={!editable} onChange={others => set({ others })} />
              <div className="space-y-2 rounded-md border p-3">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox checked={form.registered} disabled={!editable} onCheckedChange={value => set({ registered: value === true })} />
                  Subcontractor is GST-registered (claim input GST)
                </label>
                {form.registered && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1"><Label className="text-xs">GSTIN</Label>
                      <Input maxLength={15} disabled={!editable} value={form.gstin} onChange={e => set({ gstin: e.target.value })} /></div>
                    <div className="space-y-1"><Label className="text-xs">GST rate %</Label>
                      <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.gstRate} onChange={e => set({ gstRate: e.target.value })} /></div>
                    <div className="space-y-1"><Label className="text-xs">State</Label>
                      <Select value={form.state || "none"} disabled={!editable} onValueChange={value => set({ state: value === "none" ? "" : value })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">From GSTIN</SelectItem>
                          {INDIAN_STATE_OPTIONS.map(state => <SelectItem key={state.code} value={state.code}>{state.name}</SelectItem>)}
                        </SelectContent>
                      </Select></div>
                    <div className="space-y-1"><Label className="text-xs">GST split</Label>
                      <Select value={form.gstType} disabled={!editable} onValueChange={value => set({ gstType: value as DraftForm["gstType"] })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="auto">By state ({bill.gst.type === "INTRA" ? "now CGST + SGST" : "now IGST"})</SelectItem>
                          <SelectItem value="INTRA">CGST + SGST</SelectItem>
                          <SelectItem value="INTER">IGST</SelectItem>
                        </SelectContent>
                      </Select></div>
                  </div>
                )}
                <p className="text-xs text-muted-foreground">
                  Company state {stateLabel(bill.gst.companyStateCode) || "not set"} · subcontractor state {stateLabel(bill.gst.subcontractorStateCode) || "not set"}.
                </p>
              </div>
              <div className="space-y-1"><Label className="text-xs">Remarks</Label>
                <Textarea rows={2} maxLength={1000} disabled={!editable} value={form.remarks} onChange={e => set({ remarks: e.target.value })} /></div>
              {editable && <div className="flex justify-end"><Button size="sm" disabled={busy} onClick={() => save()}>Save and recalculate</Button></div>}
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel title="Amount payable"><TotalsTable rows={rows} /></Panel>
            {(bill.status === "approved" || bill.status === "paid") && (
              <Panel title="Payments" description={`Paid ${formatINR(bill.paidAmount)} of ${formatINR(t.netPayable)}`}>
                {bill.payments.length === 0 ? <p className="text-sm text-muted-foreground">No payments yet.</p> : (
                  <DataTable>
                    <thead><tr><Th>Date</Th><Th align="right">Amount</Th><Th>Method</Th><Th>Reference</Th></tr></thead>
                    <tbody>
                      {bill.payments.map(p => (
                        <Tr key={p._id}><Td>{formatDate(p.date)}</Td><Td align="right">{formatINR(p.amount)}</Td><Td>{PAYMENT_METHOD_LABELS[p.method]}</Td><Td>{p.reference || "—"}</Td></Tr>
                      ))}
                    </tbody>
                  </DataTable>
                )}
              </Panel>
            )}
            {bill.status === "cancelled" && <Panel title="Cancelled"><p className="text-sm">{bill.cancelReason}</p></Panel>}
          </div>
        </div>
      </div>

      <Dialog open={paying} onOpenChange={value => !value && setPaying(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Pay {name}</DialogTitle>
            <DialogDescription>Outstanding {formatINR(due)}. Posts Dr Accounts Payable, Cr Bank (Cash for cash payments).</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className="text-xs">Date</Label>
              <Input type="date" max={todayLocal()} value={payment.date} onChange={e => setPayment(p => ({ ...p, date: e.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Amount</Label>
              <Input type="number" min="0" step="0.01" value={payment.amount} onChange={e => setPayment(p => ({ ...p, amount: e.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Method</Label>
              <Select value={payment.method} onValueChange={value => setPayment(p => ({ ...p, method: value as PaymentMethod }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-1"><Label className="text-xs">Reference</Label>
              <Input maxLength={100} value={payment.reference} onChange={e => setPayment(p => ({ ...p, reference: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPaying(false)}>Cancel</Button>
            <Button disabled={busy || !(Number(payment.amount) > 0)} onClick={() => run(() => contractsAPI.paySubBill(bill._id, {
              date: payment.date, amount: Number(payment.amount), method: payment.method, reference: payment.reference.trim() || undefined,
            }), "Payment recorded", "Could not record the payment").then(ok => { if (ok) { setPaying(false); reload(); } })}>
              Record payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={returning}
        title={`Return ${name}`}
        description="The bill goes back to draft and its measurements become unbilled again."
        confirmLabel="Return to draft"
        onClose={() => setReturning(false)}
        onConfirm={async reason => {
          if (await run(() => contractsAPI.returnSubBill(bill._id, reason), "Bill returned to draft", "Could not return the bill")) { setReturning(false); reload(); }
        }}
      />
      <ReasonDialog
        open={cancelling}
        title={`Cancel ${name}`}
        description={bill.status === "approved" ? "The approval journal is reversed and the measurements become unbilled." : "The measurements become unbilled."}
        confirmLabel="Cancel bill"
        destructive
        onClose={() => setCancelling(false)}
        onConfirm={async reason => {
          if (await run(() => contractsAPI.cancelSubBill(bill._id, reason), "Bill cancelled", "Could not cancel the bill")) { setCancelling(false); reload(); }
        }}
      />
    </div>
  );
}
