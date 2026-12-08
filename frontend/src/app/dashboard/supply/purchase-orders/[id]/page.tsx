"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { AlertCircle, ArrowLeft, Ban, CheckCircle2, Lock, PackageCheck, Pencil, Printer, Send, Undo2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import { supplyAPI, supplyError, type PurchaseOrderDetail } from "@/lib/api/supplyAPI";
import { formatDate, formatINR, formatQty, formatRate, PO_STATUS_LABELS, projectLabel } from "@/components/supply/format";
import { GrnDialog } from "@/components/supply/GrnDialog";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge } from "@/components/supply/StatusBadge";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

type Action = "submit" | "approve" | "return" | "cancel" | "close";

const ACTIONS: Record<Action, { title: string; description: string; confirm: string; ask: "required" | "none"; label?: string; destructive?: boolean }> = {
  submit: { title: "Submit for approval?", description: "The PO can no longer be edited unless an approver returns it.", confirm: "Submit", ask: "none" },
  approve: { title: "Approve this purchase order?", description: "Once approved, the store can receive goods against it.", confirm: "Approve", ask: "none" },
  return: { title: "Return for changes?", description: "The PO goes back to draft with your note for the buyer.", confirm: "Return to draft", ask: "required", label: "Note" },
  cancel: { title: "Cancel this purchase order?", description: "Only possible before any goods are received. This cannot be undone.", confirm: "Cancel PO", ask: "required", destructive: true },
  close: { title: "Close this purchase order?", description: "Short-closes the PO: nothing more can be received against it.", confirm: "Close PO", ask: "none" },
};

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><div className="text-xs text-muted-foreground">{label}</div><div>{children}</div></div>
);

export default function PurchaseOrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const permissions = useSupplyPermissions();
  const { user } = useAuth();
  const [po, setPo] = useState<PurchaseOrderDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [receiving, setReceiving] = useState(false);

  const load = useCallback(async () => {
    try {
      setPo(await supplyAPI.getPurchaseOrder(id));
    } catch (error) {
      toast.error(supplyError(error, "Could not load the purchase order"));
      setFailed(true);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (failed) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        This purchase order could not be loaded. <Link href="/dashboard/supply/purchase-orders" className="text-[#970E2C] hover:underline">Back to purchase orders</Link>
      </div>
    );
  }
  if (!po) return <Skeleton className="h-96 w-full" />;

  const run = async (note: string) => {
    if (!action) return;
    try {
      if (action === "submit") await supplyAPI.submitPurchaseOrder(po._id);
      if (action === "approve") await supplyAPI.approvePurchaseOrder(po._id);
      if (action === "return") await supplyAPI.returnPurchaseOrder(po._id, note);
      if (action === "cancel") await supplyAPI.cancelPurchaseOrder(po._id, note);
      if (action === "close") await supplyAPI.closePurchaseOrder(po._id);
      toast.success({ submit: "Submitted for approval", approve: "Approved", return: "Returned to draft", cancel: "Cancelled", close: "Closed" }[action]);
      setAction(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not update the purchase order"));
    }
  };

  const manage = permissions.manageProcurement;
  const intra = po.taxType === "INTRA";
  const ownPo = po.createdBy?._id === user?._id;
  const receivable = ["approved", "partially_received"].includes(po.status);
  const hasReceipts = po.grns.some(g => g.status === "posted");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Back to purchase orders">
            <Link href="/dashboard/supply/purchase-orders"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">{po.poNumber}</h2>
              <StatusBadge status={po.status} label={PO_STATUS_LABELS[po.status]} />
            </div>
            <p className="text-sm text-muted-foreground">{po.vendorName}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline" className="gap-1.5">
            <Link href={`/dashboard/supply/purchase-orders/${po._id}/print`}><Printer className="h-4 w-4" /> Print</Link>
          </Button>
          {manage && po.status === "draft" && (
            <>
              <Button asChild size="sm" variant="outline" className="gap-1.5">
                <Link href={`/dashboard/supply/purchase-orders/${po._id}/edit`}><Pencil className="h-4 w-4" /> Edit</Link>
              </Button>
              <Button size="sm" className="gap-1.5" onClick={() => setAction("submit")}><Send className="h-4 w-4" /> Submit</Button>
            </>
          )}
          {permissions.approve && po.status === "submitted" && (
            <>
              <Button
                size="sm" className="gap-1.5" onClick={() => setAction("approve")}
                title={ownPo ? "Only Root or an administrator may approve a PO they created" : undefined}
              >
                <CheckCircle2 className="h-4 w-4" /> Approve
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAction("return")}><Undo2 className="h-4 w-4" /> Return</Button>
            </>
          )}
          {permissions.receive && receivable && (
            <Button size="sm" className="gap-1.5" onClick={() => setReceiving(true)}><PackageCheck className="h-4 w-4" /> Receive goods</Button>
          )}
          {manage && ["approved", "partially_received", "received"].includes(po.status) && (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setAction("close")}><Lock className="h-4 w-4" /> Close</Button>
          )}
          {manage && ["draft", "submitted", "approved"].includes(po.status) && !hasReceipts && (
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setAction("cancel")}><Ban className="h-4 w-4" /> Cancel</Button>
          )}
        </div>
      </div>

      {po.status === "draft" && po.returnNote && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div><span className="font-medium">Returned for changes:</span> {po.returnNote}</div>
        </div>
      )}
      {po.status === "cancelled" && po.cancelReason && (
        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          Cancelled by {po.cancelledBy?.name ?? "—"} on {formatDate(po.cancelledAt)}: {po.cancelReason}
        </div>
      )}

      <Card>
        <CardContent className="grid gap-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Field label="PO date">{formatDate(po.poDate)}</Field>
          <Field label="Expected delivery">{formatDate(po.expectedDelivery)}</Field>
          <Field label="Project">{projectLabel(po.project) || "—"}</Field>
          <Field label="Deliver to">{po.deliveryStore ? `${po.deliveryStore.code} · ${po.deliveryStore.name}` : "—"}</Field>
          <Field label="Vendor GSTIN">{po.vendorGstin || "Unregistered"}</Field>
          <Field label="Vendor state">{po.vendorState} ({po.vendorStateCode})</Field>
          <Field label="GST">{intra ? "CGST + SGST (same state)" : "IGST (inter-state)"}</Field>
          <Field label="From RFQ">
            {po.rfq ? <Link href={`/dashboard/supply/rfqs/${po.rfq._id}`} className="text-[#970E2C] hover:underline">{po.rfq.rfqNumber}</Link> : "—"}
          </Field>
          <Field label="Created">{formatDate(po.createdAt)}{po.createdBy ? ` by ${po.createdBy.name}` : ""}</Field>
          {po.submittedAt && <Field label="Submitted">{formatDate(po.submittedAt)}{po.submittedBy ? ` by ${po.submittedBy.name}` : ""}</Field>}
          {po.approvedAt && <Field label="Approved">{formatDate(po.approvedAt)}{po.approvedBy ? ` by ${po.approvedBy.name}` : ""}</Field>}
          {po.closedAt && <Field label="Closed">{formatDate(po.closedAt)}{po.closedBy ? ` by ${po.closedBy.name}` : ""}</Field>}
          {po.paymentTerms && <div className="sm:col-span-2"><Field label="Payment terms">{po.paymentTerms}</Field></div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Lines</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>HSN</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">GST</TableHead>
                  <TableHead className="text-right">Taxable</TableHead>
                  <TableHead className="text-right">{intra ? "CGST + SGST" : "IGST"}</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Received</TableHead>
                  <TableHead className="text-right">Rejected</TableHead>
                  <TableHead className="text-right">Pending</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {po.lines.map(line => (
                  <TableRow key={line._id}>
                    <TableCell>
                      <div className="font-medium">{line.item?.code}</div>
                      <div className="text-xs text-muted-foreground">{line.description}</div>
                    </TableCell>
                    <TableCell>{line.hsnCode || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(line.quantity)} {line.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatRate(line.rate)}</TableCell>
                    <TableCell className="text-right tabular-nums">{line.gstRate}%</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(line.taxableValue)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(line.cgst + line.sgst + line.igst)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(line.total)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatQty(line.receivedQty)}</TableCell>
                    <TableCell className="text-right tabular-nums">{line.rejectedQty ? formatQty(line.rejectedQty) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatQty(Math.max(0, line.quantity - line.receivedQty))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={5} className="text-right font-medium">Totals</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(po.subtotal)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {intra ? `${formatINR(po.cgstTotal)} + ${formatINR(po.sgstTotal)}` : formatINR(po.igstTotal)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatINR(po.grandTotal)}</TableCell>
                  <TableCell colSpan={3} />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3"><CardTitle className="text-base">Goods receipts</CardTitle></CardHeader>
          <CardContent>
            {po.grns.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing received yet.</p>
            ) : (
              <ul className="divide-y text-sm">
                {po.grns.map(grn => (
                  <li key={grn._id} className="flex items-center justify-between gap-2 py-2">
                    <Link href={`/dashboard/supply/grns/${grn._id}`} className="font-medium text-[#970E2C] hover:underline">{grn.grnNumber}</Link>
                    <span className="text-muted-foreground">{formatDate(grn.receiptDate)}</span>
                    <span className="tabular-nums">{formatINR(grn.grandTotal)}</span>
                    <StatusBadge status={grn.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        {(po.terms || po.notes) && (
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-base">Terms and notes</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              {po.terms && <p className="whitespace-pre-wrap">{po.terms}</p>}
              {po.notes && <p className="whitespace-pre-wrap text-muted-foreground">Internal: {po.notes}</p>}
            </CardContent>
          </Card>
        )}
      </div>

      <ReasonDialog
        open={!!action}
        title={action ? ACTIONS[action].title : ""}
        description={action ? ACTIONS[action].description : ""}
        confirmLabel={action ? ACTIONS[action].confirm : ""}
        label={action ? ACTIONS[action].label ?? "Reason" : "Reason"}
        ask={action ? ACTIONS[action].ask : "none"}
        destructive={action ? ACTIONS[action].destructive : false}
        onClose={() => setAction(null)}
        onConfirm={run}
      />
      <GrnDialog open={receiving} poId={po._id} onClose={() => setReceiving(false)} onPosted={() => { setReceiving(false); load(); }} />
    </div>
  );
}
