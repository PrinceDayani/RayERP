"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, Panel, StatusPill, Td, Th, Tr } from "@/components/projects/ui/primitives";
import { contractsAPI, type ClientAdvance, type ContractSettings } from "@/lib/api/contractsAPI";
import { ReasonDialog } from "./ReasonDialog";
import { INDIAN_STATE_OPTIONS, formatDate, formatINR, todayLocal } from "./format";
import { emptyPage, useAction, useLoad } from "./useContracts";

const TERM_FIELDS = [
  { key: "retentionPercent", label: "Retention %" },
  { key: "advanceRecoveryPercent", label: "Advance recovery % of bill" },
  { key: "tdsPercent", label: "TDS %" },
  { key: "labourCessPercent", label: "Labour cess %" },
  { key: "securityDepositPercent", label: "Security deposit %" },
  { key: "gstRate", label: "GST rate %" },
] as const;

type TermKey = typeof TERM_FIELDS[number]["key"];

/** Project contract terms that new RA bills start from, the client's GST identity, and mobilisation advances. */
export function ContractSettingsPanel({ projectId, canManage, onChanged }: { projectId: string; canManage: boolean; onChanged?: () => void }) {
  const settings = useLoad(() => contractsAPI.settings(projectId), projectId, "Could not load the contract terms", null as ContractSettings | null);
  const advances = useLoad(() => contractsAPI.listAdvances({ project: projectId, limit: 50 }), projectId, "Could not load advances", emptyPage<ClientAdvance>());
  const { busy, run } = useAction();

  const [terms, setTerms] = useState<Record<TermKey, string>>({} as Record<TermKey, string>);
  const [clientGstin, setClientGstin] = useState("");
  const [clientState, setClientState] = useState("");
  const [recording, setRecording] = useState(false);
  const [advance, setAdvance] = useState({ date: todayLocal(), amount: "", bankReference: "", remarks: "" });
  const [cancelling, setCancelling] = useState<ClientAdvance | null>(null);

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setTerms(Object.fromEntries(TERM_FIELDS.map(f => [f.key, String(s[f.key] ?? "")])) as Record<TermKey, string>);
    setClientGstin(s.clientGstin ?? "");
    setClientState(s.clientStateCode ?? "");
  }, [settings.data]);

  const s = settings.data;
  const reload = () => { settings.reload(); advances.reload(); onChanged?.(); };

  const save = () => run(
    () => contractsAPI.saveSettings(projectId, {
      ...Object.fromEntries(TERM_FIELDS.map(f => [f.key, Number(terms[f.key] || 0)])),
      clientGstin: clientGstin.trim().toUpperCase() || undefined,
      clientState: clientState || undefined,
    }),
    "Contract terms saved",
    "Could not save the contract terms"
  ).then(ok => ok && reload());

  const recordAdvance = () => run(
    () => contractsAPI.createAdvance({
      project: projectId,
      date: advance.date,
      amount: Number(advance.amount),
      bankReference: advance.bankReference.trim() || undefined,
      remarks: advance.remarks.trim() || undefined,
    }),
    "Advance recorded and posted",
    "Could not record the advance"
  ).then(ok => {
    if (!ok) return;
    setRecording(false);
    setAdvance({ date: todayLocal(), amount: "", bankReference: "", remarks: "" });
    reload();
  });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Contract terms" description="Defaults for new client RA bills; each bill can still be changed while it is a draft.">
        {!s ? <p className="text-sm text-muted-foreground">Loading…</p> : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              {TERM_FIELDS.map(field => (
                <div key={field.key} className="space-y-1">
                  <Label htmlFor={`term-${field.key}`} className="text-xs">{field.label}</Label>
                  <Input id={`term-${field.key}`} type="number" min="0" max="100" step="any" disabled={!canManage}
                    value={terms[field.key] ?? ""} onChange={e => setTerms(t => ({ ...t, [field.key]: e.target.value }))} />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="client-gstin" className="text-xs">Client GSTIN</Label>
                <Input id="client-gstin" maxLength={15} disabled={!canManage} value={clientGstin} onChange={e => setClientGstin(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Client state (place of supply)</Label>
                <Select value={clientState || "auto"} onValueChange={value => setClientState(value === "auto" ? "" : value)} disabled={!canManage}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="auto">From GSTIN or client address</SelectItem>
                    {INDIAN_STATE_OPTIONS.map(state => <SelectItem key={state.code} value={state.code}>{state.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Company state: {s.companyState || "not set in the organisation profile"}.
              Client: {s.client?.name || "not linked"}{s.clientState ? `, ${s.clientState}` : ""}.
              {s.companyStateCode && (s.clientStateCode || s.clientStateFromAddress)
                ? ` Bills will charge ${s.companyStateCode === (s.clientStateCode || s.clientStateFromAddress) ? "CGST + SGST" : "IGST"}.`
                : " Set both states so bills pick CGST + SGST or IGST correctly."}
            </p>
            {canManage && (
              <div className="flex justify-end">
                <Button size="sm" onClick={save} disabled={busy} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />}Save terms</Button>
              </div>
            )}
          </div>
        )}
      </Panel>

      <Panel
        title="Mobilisation advances"
        description={s ? `Received ${formatINR(s.advances.received)} · recovered ${formatINR(s.advances.recovered)} · outstanding ${formatINR(s.advances.outstanding)}` : undefined}
        actions={canManage && <Button size="sm" variant="outline" className="gap-1" onClick={() => setRecording(true)}><Plus className="h-4 w-4" /> Record advance</Button>}
      >
        {!advances.data || advances.data.items.length === 0 ? (
          <p className="text-sm text-muted-foreground">No advances recorded.</p>
        ) : (
          <DataTable>
            <thead><tr><Th>Date</Th><Th align="right">Amount</Th><Th>Bank ref.</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {advances.data.items.map(item => (
                <Tr key={item._id}>
                  <Td>{formatDate(item.date)}</Td>
                  <Td align="right">{formatINR(item.amount)}</Td>
                  <Td>{item.bankReference || "—"}</Td>
                  <Td><StatusPill status={item.status === "posted" ? "approved" : "cancelled"} label={item.status} /></Td>
                  <Td align="right">
                    {canManage && item.status === "posted" && (
                      <Button variant="ghost" size="sm" aria-label="Cancel advance" onClick={() => setCancelling(item)}><XCircle className="h-4 w-4" /></Button>
                    )}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </DataTable>
        )}
      </Panel>

      <Dialog open={recording} onOpenChange={value => !value && setRecording(false)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Record client advance</DialogTitle>
            <DialogDescription>Posts Dr Bank, Cr Mobilisation Advances from Clients. RA bills recover it.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label htmlFor="adv-date">Date received</Label>
              <Input id="adv-date" type="date" max={todayLocal()} value={advance.date} onChange={e => setAdvance(a => ({ ...a, date: e.target.value }))} /></div>
            <div className="space-y-1"><Label htmlFor="adv-amount">Amount</Label>
              <Input id="adv-amount" type="number" min="0" step="0.01" value={advance.amount} onChange={e => setAdvance(a => ({ ...a, amount: e.target.value }))} /></div>
            <div className="col-span-2 space-y-1"><Label htmlFor="adv-ref">Bank reference</Label>
              <Input id="adv-ref" maxLength={100} value={advance.bankReference} onChange={e => setAdvance(a => ({ ...a, bankReference: e.target.value }))} /></div>
            <div className="col-span-2 space-y-1"><Label htmlFor="adv-remarks">Remarks</Label>
              <Input id="adv-remarks" maxLength={500} value={advance.remarks} onChange={e => setAdvance(a => ({ ...a, remarks: e.target.value }))} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecording(false)}>Cancel</Button>
            <Button onClick={recordAdvance} disabled={busy || !(Number(advance.amount) > 0)}>Record</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={!!cancelling}
        title="Cancel advance"
        description={cancelling ? `Reverses the posting of ${formatINR(cancelling.amount)} received on ${formatDate(cancelling.date)}.` : ""}
        confirmLabel="Cancel advance"
        destructive
        onClose={() => setCancelling(null)}
        onConfirm={async reason => {
          if (!cancelling) return;
          const ok = await run(() => contractsAPI.cancelAdvance(cancelling._id, reason), "Advance cancelled", "Could not cancel the advance");
          if (ok) { setCancelling(null); reload(); }
        }}
      />
    </div>
  );
}
