"use client";

import { useState } from "react";
import { CheckCircle2, Pencil, RotateCcw, Send, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusPill } from "@/components/projects/ui/primitives";
import { contractsAPI, type Measurement } from "@/lib/api/contractsAPI";
import { MeasurementPhotos } from "./MeasurementPhotos";
import { ReasonDialog } from "./ReasonDialog";
import { formatDate, formatQty, refId, refName } from "./format";
import { useAction, useContractsPermissions } from "./useContracts";

const EDITABLE = ["draft", "rejected"];

/** One measurement entry with its dimensions and photos, and the workflow actions the caller may take. */
export function MeasurementDetailDialog({
  entry, onClose, onEdit, onChanged,
}: {
  entry: Measurement | null;
  onClose: () => void;
  onEdit: (entry: Measurement) => void;
  onChanged: () => void;
}) {
  const perms = useContractsPermissions();
  const { busy, run } = useAction();
  const [rejecting, setRejecting] = useState(false);
  const [reopening, setReopening] = useState(false);

  if (!entry) return null;
  const editable = EDITABLE.includes(entry.status);
  const billed = !!entry.raBill || !!entry.subcontractBill;
  const ownEntry = refId(entry.measuredBy) === perms.userId || refId(entry.createdBy) === perms.userId;
  const canVerifyThis = perms.canVerify && (!ownEntry || perms.isAdmin);

  const act = async (action: () => Promise<unknown>, success: string, failure: string, close = false) => {
    if (await run(action, success, failure)) {
      onChanged();
      if (close) onClose();
    }
  };

  const bill = entry.raBill && typeof entry.raBill === "object"
    ? `${entry.raBill.raNumber}${entry.raBill.billNumber ? ` (${entry.raBill.billNumber})` : ""}`
    : entry.subcontractBill && typeof entry.subcontractBill === "object"
      ? entry.subcontractBill.billNumber || `Bill ${entry.subcontractBill.sequence}`
      : "";

  return (
    <>
      <Dialog open={!!entry} onOpenChange={value => !value && onClose()}>
        <DialogContent className="max-h-[92vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex flex-wrap items-center gap-2">
              {entry.mbNumber} <StatusPill status={entry.status} />
              <StatusPill tone="neutral" label={entry.scope === "client" ? "Client" : "Subcontract"} />
            </DialogTitle>
            <DialogDescription>
              {entry.itemCode ? `${entry.itemCode} — ` : ""}{entry.itemDescription}
            </DialogDescription>
          </DialogHeader>

          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-3">
            <div><dt className="text-xs text-muted-foreground">Date</dt><dd>{formatDate(entry.date)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Quantity</dt><dd className="font-medium">{formatQty(entry.quantity)} {entry.unit}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Location / chainage</dt><dd>{entry.location || "—"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Measured by</dt><dd>{refName(entry.measuredBy) || "—"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Checked by</dt><dd>{refName(entry.checkedBy) || "—"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">Recorded by</dt><dd>{refName(entry.createdBy) || "—"}</dd></div>
            {entry.workOrder && typeof entry.workOrder === "object" && (
              <div><dt className="text-xs text-muted-foreground">Work order</dt><dd>{entry.workOrder.woNumber} — {entry.workOrder.subcontractorName}</dd></div>
            )}
            {bill && <div><dt className="text-xs text-muted-foreground">Billed on</dt><dd>{bill}</dd></div>}
            {entry.description && <div className="col-span-full"><dt className="text-xs text-muted-foreground">Description</dt><dd>{entry.description}</dd></div>}
            {entry.rejectionReason && (
              <div className="col-span-full"><dt className="text-xs text-muted-foreground">Returned with</dt><dd className="text-rose-700 dark:text-rose-400">{entry.rejectionReason}</dd></div>
            )}
            {entry.remarks && <div className="col-span-full"><dt className="text-xs text-muted-foreground">Remarks</dt><dd>{entry.remarks}</dd></div>}
          </dl>

          {entry.dimensions.length > 0 ? (
            <div className="overflow-x-auto rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-2 py-1.5 text-left">Description</th>
                    <th className="px-2 py-1.5 text-right">Nos</th>
                    <th className="px-2 py-1.5 text-right">L</th>
                    <th className="px-2 py-1.5 text-right">B</th>
                    <th className="px-2 py-1.5 text-right">D/H</th>
                    <th className="px-2 py-1.5 text-right">Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {entry.dimensions.map((row, index) => (
                    <tr key={index} className="border-t">
                      <td className="px-2 py-1">{row.description || "—"}{row.deduct ? " (deduct)" : ""}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{row.nos ?? ""}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{row.length ?? ""}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{row.breadth ?? ""}</td>
                      <td className="px-2 py-1 text-right tabular-nums">{row.depth ?? ""}</td>
                      <td className={`px-2 py-1 text-right tabular-nums ${row.deduct ? "text-rose-600 dark:text-rose-400" : ""}`}>
                        {row.deduct ? "−" : ""}{formatQty(row.quantity)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Quantity entered directly.</p>
          )}

          <div className="space-y-1.5">
            <p className="text-sm font-medium">Photos</p>
            <MeasurementPhotos entry={entry} editable={editable && perms.canMeasure} onChanged={onChanged} />
          </div>

          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <div className="flex flex-wrap gap-2">
              {editable && perms.canMeasure && (
                <Button variant="outline" size="sm" className="gap-1 text-rose-600" disabled={busy}
                  onClick={() => act(() => contractsAPI.deleteMeasurement(entry._id), "Measurement deleted", "Could not delete the measurement", true)}>
                  <Trash2 className="h-4 w-4" /> Delete
                </Button>
              )}
              {entry.status === "verified" && !billed && perms.canVerify && (
                <Button variant="outline" size="sm" className="gap-1" disabled={busy} onClick={() => setReopening(true)}>
                  <RotateCcw className="h-4 w-4" /> Reopen
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {editable && perms.canMeasure && (
                <>
                  <Button variant="outline" size="sm" className="gap-1" onClick={() => onEdit(entry)}><Pencil className="h-4 w-4" /> Edit</Button>
                  <Button size="sm" className="gap-1" disabled={busy}
                    onClick={() => act(() => contractsAPI.submitMeasurement(entry._id), "Submitted for verification", "Could not submit the measurement")}>
                    <Send className="h-4 w-4" /> Submit
                  </Button>
                </>
              )}
              {entry.status === "submitted" && canVerifyThis && (
                <>
                  <Button variant="outline" size="sm" className="gap-1 text-rose-600" disabled={busy} onClick={() => setRejecting(true)}>
                    <XCircle className="h-4 w-4" /> Reject
                  </Button>
                  <Button size="sm" className="gap-1" disabled={busy}
                    onClick={() => act(() => contractsAPI.verifyMeasurement(entry._id), "Measurement verified", "Could not verify the measurement")}>
                    <CheckCircle2 className="h-4 w-4" /> Verify
                  </Button>
                </>
              )}
              {entry.status === "submitted" && perms.canVerify && !canVerifyThis && (
                <p className="text-xs text-muted-foreground">You measured or recorded this entry, so someone else must verify it.</p>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReasonDialog
        open={rejecting}
        title={`Reject ${entry.mbNumber}`}
        description="The entry goes back to the recorder for correction."
        confirmLabel="Reject"
        destructive
        onClose={() => setRejecting(false)}
        onConfirm={async reason => {
          await act(() => contractsAPI.rejectMeasurement(entry._id, reason), "Measurement rejected", "Could not reject the measurement");
          setRejecting(false);
        }}
      />
      <ReasonDialog
        open={reopening}
        title={`Reopen ${entry.mbNumber}`}
        description={entry.scope === "client"
          ? "Its quantity is taken off the BOQ item's executed quantity and the entry goes back for correction."
          : "The entry goes back for correction."}
        confirmLabel="Reopen"
        onClose={() => setReopening(false)}
        onConfirm={async reason => {
          await act(() => contractsAPI.reopenMeasurement(entry._id, reason), "Measurement reopened", "Could not reopen the measurement");
          setReopening(false);
        }}
      />
    </>
  );
}
