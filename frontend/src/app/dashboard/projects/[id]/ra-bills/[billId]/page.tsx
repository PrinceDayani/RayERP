"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, BadgeCheck, Banknote, Printer, RefreshCw, Send, Trash2, Undo2, XCircle } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, LoadingRows, Panel, StatusPill, Td, Th, Tr } from "@/components/projects/ui/primitives";
import { contractsAPI, contractsError, type RABill, type RABillTotals } from "@/lib/api/contractsAPI";
import { ContractsHeader } from "@/components/contracts/ContractsHeader";
import { ReasonDialog } from "@/components/contracts/ReasonDialog";
import { AmountLinesEditor, fromAmountDrafts, toAmountDrafts, type AmountLineDraft } from "@/components/contracts/AmountLinesEditor";
import { TotalsTable, type TotalsRow } from "@/components/contracts/TotalsTable";
import { printRaBill } from "@/components/contracts/billPrint";
import { INDIAN_STATE_OPTIONS, formatDate, formatINR, formatQty, refId, refName, stateLabel, toDayInput, todayLocal } from "@/components/contracts/format";
import { useAction, useContractsPermissions, useLoad } from "@/components/contracts/useContracts";

interface DraftForm {
  periodFrom: string;
  periodTo: string;
  billDate: string;
  remarks: string;
  retentionPercent: string;
  advanceRecoveryMode: "amount" | "percent";
  advanceRecoveryValue: string;
  tdsPercent: string;
  labourCessPercent: string;
  securityDepositPercent: string;
  others: AmountLineDraft[];
  gstRate: string;
  gstType: "auto" | "INTRA" | "INTER";
  clientGstin: string;
  clientState: string;
}

const toForm = (bill: RABill): DraftForm => ({
  periodFrom: toDayInput(bill.periodFrom),
  periodTo: toDayInput(bill.periodTo),
  billDate: toDayInput(bill.billDate),
  remarks: bill.remarks ?? "",
  retentionPercent: String(bill.deductions.retentionPercent),
  advanceRecoveryMode: bill.deductions.advanceRecoveryMode,
  advanceRecoveryValue: String(bill.deductions.advanceRecoveryValue),
  tdsPercent: String(bill.deductions.tdsPercent),
  labourCessPercent: String(bill.deductions.labourCessPercent),
  securityDepositPercent: String(bill.deductions.securityDepositPercent),
  others: toAmountDrafts(bill.deductions.others),
  gstRate: String(bill.gst.rate),
  gstType: "auto",
  clientGstin: bill.gst.clientGstin ?? "",
  clientState: bill.gst.clientStateCode ?? "",
});

const totalsRows = (t: RABillTotals, bill: RABill): TotalsRow[] => [
  ["Gross value this bill", t.gross, true],
  ...(bill.gst.type === "INTRA"
    ? [[`CGST @ ${bill.gst.rate / 2}%`, t.cgst], [`SGST @ ${bill.gst.rate / 2}%`, t.sgst]] as TotalsRow[]
    : [[`IGST @ ${bill.gst.rate}%`, t.igst]] as TotalsRow[]),
  [`Retention @ ${bill.deductions.retentionPercent}%`, -t.retention],
  ["Mobilisation advance recovery", -t.advanceRecovery],
  [`TDS @ ${bill.deductions.tdsPercent}%`, -t.tds],
  [`Labour cess @ ${bill.deductions.labourCessPercent}%`, -t.labourCess],
  [`Security deposit @ ${bill.deductions.securityDepositPercent}%`, -t.securityDeposit],
  ["Other deductions", -t.otherDeductions],
  ["Net receivable", t.netReceivable, true],
];

export default function RaBillPage() {
  const params = useParams();
  const projectId = params.id as string;
  const billId = params.billId as string;
  const router = useRouter();
  const perms = useContractsPermissions();
  const { data: bill, reload } = useLoad(() => contractsAPI.getRaBill(billId), billId, "Could not load the RA bill", null as RABill | null);
  const { busy, run } = useAction();

  const [form, setForm] = useState<DraftForm | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [certifying, setCertifying] = useState(false);
  const [certify, setCertify] = useState({ certifiedDate: todayLocal(), certificateReference: "", remarks: "", qty: {} as Record<string, string> });
  const [receiving, setReceiving] = useState(false);
  const [receipt, setReceipt] = useState({ date: todayLocal(), amount: "", bankReference: "" });
  const [returning, setReturning] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    if (bill) setForm(toForm(bill));
  }, [bill]);

  if (!bill || !form) {
    return <div className="p-6"><LoadingRows rows={6} /></div>;
  }

  const projectName = refName(bill.project) || "Project";
  const isDraft = bill.status === "draft";
  const editable = isDraft && perms.canManageRa;
  const ownSubmission = refId(bill.submittedBy) === perms.userId;
  const due = (bill.certified?.netReceivable ?? 0) - bill.receivedAmount;
  const set = (patch: Partial<DraftForm>) => setForm(f => (f ? { ...f, ...patch } : f));

  const save = (refreshOnly = false) => run(async () => {
    const updated = await contractsAPI.updateRaBill(bill._id, refreshOnly ? {} : {
      periodFrom: form.periodFrom,
      periodTo: form.periodTo,
      billDate: form.billDate,
      remarks: form.remarks,
      deductions: {
        retentionPercent: Number(form.retentionPercent || 0),
        advanceRecoveryMode: form.advanceRecoveryMode,
        advanceRecoveryValue: Number(form.advanceRecoveryValue || 0),
        tdsPercent: Number(form.tdsPercent || 0),
        labourCessPercent: Number(form.labourCessPercent || 0),
        securityDepositPercent: Number(form.securityDepositPercent || 0),
        others: fromAmountDrafts(form.others),
      },
      gst: {
        rate: Number(form.gstRate || 0),
        type: form.gstType === "auto" ? undefined : form.gstType,
        clientGstin: form.clientGstin.trim().toUpperCase(),
        clientState: form.clientState,
      },
    });
    setWarnings(updated.warnings ?? []);
  }, refreshOnly ? "Bill refreshed from the latest verified measurements" : "Bill saved and recalculated", "Could not save the bill").then(ok => ok && reload());

  const print = async () => {
    try {
      const annexure = await contractsAPI.raBillAnnexure(bill._id);
      if (!printRaBill(bill, annexure, projectName)) toast.error("Allow pop-ups to print the bill");
    } catch (error) {
      toast.error(contractsError(error, "Could not load the measurement annexure"));
    }
  };

  const openCertify = () => {
    setCertify({ certifiedDate: todayLocal(), certificateReference: "", remarks: "", qty: Object.fromEntries(bill.lines.map(l => [l.boqItemId, String(l.thisQty)])) });
    setCertifying(true);
  };

  const certifiedGross = bill.lines.reduce((sum, line) => sum + (Number(certify.qty[line.boqItemId] ?? line.thisQty) || 0) * line.rate, 0);

  return (
    <div className="min-h-full bg-background">
      <ContractsHeader
        projectId={projectId}
        projectName={projectName}
        current="ra-bills"
        title={<span className="flex items-center gap-2">{bill.raNumber} <StatusPill status={bill.status} /></span>}
        description={`${bill.billNumber ? `${bill.billNumber} · ` : ""}Period ${formatDate(bill.periodFrom)} to ${formatDate(bill.periodTo)} · BOQ version ${typeof bill.boq === "object" ? bill.boq.version : ""}`}
        actions={
          <>
            <Button variant="outline" size="sm" className="gap-1" onClick={() => router.push(`/dashboard/projects/${projectId}/ra-bills`)}>All bills</Button>
            <Button variant="outline" size="sm" className="gap-1" onClick={print}><Printer className="h-4 w-4" /> Print</Button>
            {editable && (
              <>
                <Button variant="outline" size="sm" className="gap-1 text-rose-600" disabled={busy}
                  onClick={() => run(() => contractsAPI.deleteRaBill(bill._id), "Draft deleted", "Could not delete the draft").then(ok => ok && router.push(`/dashboard/projects/${projectId}/ra-bills`))}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
                <Button variant="outline" size="sm" className="gap-1" disabled={busy} onClick={() => save(true)}><RefreshCw className="h-4 w-4" /> Refresh lines</Button>
                <Button size="sm" className="gap-1" disabled={busy}
                  onClick={() => run(() => contractsAPI.submitRaBill(bill._id), "Bill submitted; its measurements are now billed", "Could not submit the bill").then(ok => ok && reload())}>
                  <Send className="h-4 w-4" /> Submit
                </Button>
              </>
            )}
            {bill.status === "submitted" && perms.canApproveRa && (
              <>
                <Button variant="outline" size="sm" className="gap-1" disabled={busy} onClick={() => setReturning(true)}><Undo2 className="h-4 w-4" /> Return</Button>
                {(!ownSubmission || perms.isAdmin) && (
                  <Button size="sm" className="gap-1" disabled={busy} onClick={openCertify}><BadgeCheck className="h-4 w-4" /> Certify</Button>
                )}
              </>
            )}
            {bill.status === "certified" && perms.canManageRa && (
              <Button size="sm" className="gap-1" disabled={busy} onClick={() => { setReceipt({ date: todayLocal(), amount: due.toFixed(2), bankReference: "" }); setReceiving(true); }}>
                <Banknote className="h-4 w-4" /> Record receipt
              </Button>
            )}
            {((bill.status === "submitted" && (perms.canManageRa || perms.canApproveRa)) || (bill.status === "certified" && perms.canApproveRa && bill.receivedAmount === 0)) && (
              <Button variant="outline" size="sm" className="gap-1 text-rose-600" disabled={busy} onClick={() => setCancelling(true)}><XCircle className="h-4 w-4" /> Cancel bill</Button>
            )}
          </>
        }
      />

      <div className="space-y-4 p-6">
        {bill.returnReason && isDraft && (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">Returned for correction: {bill.returnReason}</p>
        )}
        {bill.status === "submitted" && ownSubmission && !perms.isAdmin && perms.canApproveRa && (
          <p className="text-xs text-muted-foreground">You submitted this bill, so someone else must certify it.</p>
        )}
        {warnings.map(warning => (
          <p key={warning} className="flex items-start gap-1.5 text-sm text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{warning}</p>
        ))}

        <Panel title="Abstract" description="Quantities up to the previous bill, in this bill, and cumulative, at BOQ rates.">
          {bill.lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">No verified, unbilled measurements in this period yet. Verify measurements, then refresh the lines.</p>
          ) : (
            <DataTable>
              <thead>
                <tr>
                  <Th>Item</Th><Th>Unit</Th><Th align="right">Rate</Th>
                  <Th align="right">Prev. qty</Th><Th align="right">This qty</Th><Th align="right">Cum. qty</Th>
                  <Th align="right">Prev. amount</Th><Th align="right">This amount</Th><Th align="right">Cum. amount</Th>
                  {bill.certified && <><Th align="right">Cert. qty</Th><Th align="right">Cert. amount</Th></>}
                </tr>
              </thead>
              <tbody>
                {bill.lines.map(line => (
                  <Tr key={line.boqItemId}>
                    <Td className="max-w-xs"><span className="font-medium">{line.itemCode}</span> <span className="text-muted-foreground">{line.description}</span></Td>
                    <Td>{line.unit}</Td>
                    <Td align="right">{formatINR(line.rate)}</Td>
                    <Td align="right">{formatQty(line.previousQty)}</Td>
                    <Td align="right" className="font-medium">{formatQty(line.thisQty)}</Td>
                    <Td align="right" className={line.cumulativeQty > line.plannedQty ? "text-amber-700 dark:text-amber-400" : ""}>{formatQty(line.cumulativeQty)}</Td>
                    <Td align="right">{formatINR(line.previousAmount)}</Td>
                    <Td align="right" className="font-medium">{formatINR(line.thisAmount)}</Td>
                    <Td align="right">{formatINR(line.cumulativeAmount)}</Td>
                    {bill.certified && <><Td align="right">{formatQty(line.certifiedQty)}</Td><Td align="right">{formatINR(line.certifiedAmount)}</Td></>}
                  </Tr>
                ))}
              </tbody>
            </DataTable>
          )}
        </Panel>

        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title={isDraft ? "Deductions and GST" : "Terms of this bill"}
            description={isDraft ? `Advance outstanding: ${formatINR(bill.advanceOutstanding)}. Saving recalculates the bill.` : undefined}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
                <div className="space-y-1"><Label className="text-xs">Period from</Label>
                  <Input type="date" disabled={!editable} max={form.periodTo || todayLocal()} value={form.periodFrom} onChange={e => set({ periodFrom: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Period to</Label>
                  <Input type="date" disabled={!editable} min={form.periodFrom} max={todayLocal()} value={form.periodTo} onChange={e => set({ periodTo: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Bill date</Label>
                  <Input type="date" disabled={!editable} max={todayLocal()} value={form.billDate} onChange={e => set({ billDate: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Retention %</Label>
                  <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.retentionPercent} onChange={e => set({ retentionPercent: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">TDS %</Label>
                  <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.tdsPercent} onChange={e => set({ tdsPercent: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Labour cess %</Label>
                  <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.labourCessPercent} onChange={e => set({ labourCessPercent: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Security deposit %</Label>
                  <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.securityDepositPercent} onChange={e => set({ securityDepositPercent: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">Advance recovery</Label>
                  <Select value={form.advanceRecoveryMode} disabled={!editable} onValueChange={value => set({ advanceRecoveryMode: value as "amount" | "percent" })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="percent">% of gross</SelectItem><SelectItem value="amount">Fixed amount</SelectItem></SelectContent>
                  </Select></div>
                <div className="space-y-1"><Label className="text-xs">{form.advanceRecoveryMode === "percent" ? "Recovery %" : "Recovery amount"}</Label>
                  <Input type="number" min="0" step="any" disabled={!editable} value={form.advanceRecoveryValue} onChange={e => set({ advanceRecoveryValue: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">GST rate %</Label>
                  <Input type="number" min="0" max="100" step="any" disabled={!editable} value={form.gstRate} onChange={e => set({ gstRate: e.target.value })} /></div>
                <div className="space-y-1"><Label className="text-xs">GST split</Label>
                  <Select value={form.gstType} disabled={!editable} onValueChange={value => set({ gstType: value as DraftForm["gstType"] })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">By state ({bill.gst.type === "INTRA" ? "now CGST + SGST" : "now IGST"})</SelectItem>
                      <SelectItem value="INTRA">CGST + SGST</SelectItem>
                      <SelectItem value="INTER">IGST</SelectItem>
                    </SelectContent>
                  </Select></div>
                <div className="space-y-1"><Label className="text-xs">Client GSTIN</Label>
                  <Input maxLength={15} disabled={!editable} value={form.clientGstin} onChange={e => set({ clientGstin: e.target.value })} /></div>
                <div className="space-y-1 md:col-span-2"><Label className="text-xs">Client state</Label>
                  <Select value={form.clientState || "none"} disabled={!editable} onValueChange={value => set({ clientState: value === "none" ? "" : value })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Not set</SelectItem>
                      {INDIAN_STATE_OPTIONS.map(state => <SelectItem key={state.code} value={state.code}>{state.name}</SelectItem>)}
                    </SelectContent>
                  </Select></div>
              </div>
              <AmountLinesEditor label="Other deductions" lines={form.others} disabled={!editable} onChange={others => set({ others })} />
              <div className="space-y-1"><Label className="text-xs">Remarks</Label>
                <Textarea rows={2} maxLength={1000} disabled={!editable} value={form.remarks} onChange={e => set({ remarks: e.target.value })} /></div>
              <p className="text-xs text-muted-foreground">
                Company state {stateLabel(bill.gst.companyStateCode) || "not set"} · client state {stateLabel(bill.gst.clientStateCode) || "not set"}.
              </p>
              {editable && (
                <div className="flex justify-end"><Button size="sm" disabled={busy} onClick={() => save()}>Save and recalculate</Button></div>
              )}
            </div>
          </Panel>

          <div className="space-y-4">
            <Panel title={bill.certified ? "Certified" : "Claimed"}>
              <TotalsTable rows={totalsRows(bill.certified ?? bill.claimed, bill)} />
              {bill.certified && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Certified {formatDate(bill.certifiedDate)} by {refName(bill.certifiedBy) || "—"}{bill.certificateReference ? ` · ref. ${bill.certificateReference}` : ""}.
                  Claimed gross was {formatINR(bill.claimed.gross)}.
                </p>
              )}
            </Panel>
            {(bill.status === "certified" || bill.status === "paid") && (
              <Panel title="Receipts" description={`Received ${formatINR(bill.receivedAmount)} of ${formatINR(bill.certified?.netReceivable)}`}>
                {bill.receipts.length === 0 ? <p className="text-sm text-muted-foreground">No receipts yet.</p> : (
                  <DataTable>
                    <thead><tr><Th>Date</Th><Th align="right">Amount</Th><Th>Bank ref.</Th><Th>Recorded by</Th></tr></thead>
                    <tbody>
                      {bill.receipts.map(r => (
                        <Tr key={r._id}><Td>{formatDate(r.date)}</Td><Td align="right">{formatINR(r.amount)}</Td><Td>{r.bankReference || "—"}</Td><Td>{refName(r.recordedBy) || "—"}</Td></Tr>
                      ))}
                    </tbody>
                  </DataTable>
                )}
              </Panel>
            )}
            {bill.status === "cancelled" && (
              <Panel title="Cancelled"><p className="text-sm">{bill.cancelReason}{bill.reversalJournalEntry ? " The certification journal was reversed." : ""}</p></Panel>
            )}
          </div>
        </div>
      </div>

      <Dialog open={certifying} onOpenChange={value => !value && setCertifying(false)}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Certify {bill.raNumber}</DialogTitle>
            <DialogDescription>Enter the quantities the client certified, if lower than claimed. Certifying posts the bill to the ledger.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1"><Label className="text-xs">Certified on</Label>
              <Input type="date" max={todayLocal()} value={certify.certifiedDate} onChange={e => setCertify(c => ({ ...c, certifiedDate: e.target.value }))} /></div>
            <div className="col-span-2 space-y-1"><Label className="text-xs">Client certificate reference</Label>
              <Input maxLength={100} value={certify.certificateReference} onChange={e => setCertify(c => ({ ...c, certificateReference: e.target.value }))} /></div>
          </div>
          <DataTable>
            <thead><tr><Th>Item</Th><Th align="right">Claimed qty</Th><Th align="right">Certified qty</Th><Th align="right">Certified amount</Th></tr></thead>
            <tbody>
              {bill.lines.filter(l => l.thisQty > 0).map(line => {
                const value = certify.qty[line.boqItemId] ?? String(line.thisQty);
                return (
                  <Tr key={line.boqItemId}>
                    <Td className="max-w-xs"><span className="font-medium">{line.itemCode}</span> <span className="text-muted-foreground">{line.description}</span></Td>
                    <Td align="right">{formatQty(line.thisQty)} {line.unit}</Td>
                    <Td align="right">
                      <Input type="number" min="0" max={line.thisQty} step="any" className="ml-auto h-8 w-28 text-right" value={value}
                        aria-label={`Certified quantity of ${line.itemCode}`}
                        onChange={e => setCertify(c => ({ ...c, qty: { ...c.qty, [line.boqItemId]: e.target.value } }))} />
                    </Td>
                    <Td align="right">{formatINR((Number(value) || 0) * line.rate)}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </DataTable>
          <p className="text-sm">Certified gross {formatINR(certifiedGross)} (claimed {formatINR(bill.claimed.gross)}). Deductions and GST are recalculated on it.</p>
          <div className="space-y-1"><Label className="text-xs">Remarks</Label>
            <Textarea rows={2} maxLength={500} value={certify.remarks} onChange={e => setCertify(c => ({ ...c, remarks: e.target.value }))} /></div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCertifying(false)}>Cancel</Button>
            <Button disabled={busy || !(certifiedGross > 0)} onClick={() => run(() => contractsAPI.certifyRaBill(bill._id, {
              certifiedDate: certify.certifiedDate,
              certificateReference: certify.certificateReference.trim() || undefined,
              remarks: certify.remarks.trim() || undefined,
              lines: bill.lines.map(line => ({ boqItemId: line.boqItemId, certifiedQty: Number(certify.qty[line.boqItemId] ?? line.thisQty) || 0 })),
            }), "Bill certified and posted", "Could not certify the bill").then(ok => { if (ok) { setCertifying(false); reload(); } })}>
              Certify and post
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={receiving} onOpenChange={value => !value && setReceiving(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record receipt — {bill.raNumber}</DialogTitle>
            <DialogDescription>Outstanding {formatINR(due)}. Posts Dr Bank, Cr Receivables.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className="text-xs">Date</Label>
              <Input type="date" max={todayLocal()} value={receipt.date} onChange={e => setReceipt(r => ({ ...r, date: e.target.value }))} /></div>
            <div className="space-y-1"><Label className="text-xs">Amount</Label>
              <Input type="number" min="0" step="0.01" value={receipt.amount} onChange={e => setReceipt(r => ({ ...r, amount: e.target.value }))} /></div>
            <div className="col-span-2 space-y-1"><Label className="text-xs">Bank reference</Label>
              <Input maxLength={100} value={receipt.bankReference} onChange={e => setReceipt(r => ({ ...r, bankReference: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiving(false)}>Cancel</Button>
            <Button disabled={busy || !(Number(receipt.amount) > 0)} onClick={() => run(() => contractsAPI.recordReceipt(bill._id, {
              date: receipt.date, amount: Number(receipt.amount), bankReference: receipt.bankReference.trim() || undefined,
            }), "Receipt recorded", "Could not record the receipt").then(ok => { if (ok) { setReceiving(false); reload(); } })}>
              Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={returning}
        title={`Return ${bill.raNumber}`}
        description="The bill goes back to draft and its measurements become unbilled again."
        confirmLabel="Return to draft"
        onClose={() => setReturning(false)}
        onConfirm={async reason => {
          if (await run(() => contractsAPI.returnRaBill(bill._id, reason), "Bill returned to draft", "Could not return the bill")) { setReturning(false); reload(); }
        }}
      />
      <ReasonDialog
        open={cancelling}
        title={`Cancel ${bill.raNumber}`}
        description={bill.status === "certified" ? "The certification journal is reversed and the measurements become unbilled." : "The measurements become unbilled."}
        confirmLabel="Cancel bill"
        destructive
        onClose={() => setCancelling(false)}
        onConfirm={async reason => {
          if (await run(() => contractsAPI.cancelRaBill(bill._id, reason), "Bill cancelled", "Could not cancel the bill")) { setCancelling(false); reload(); }
        }}
      />
    </div>
  );
}
