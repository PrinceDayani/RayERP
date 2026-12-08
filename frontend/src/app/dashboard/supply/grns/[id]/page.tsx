"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supplyAPI, supplyError, type GoodsReceipt } from "@/lib/api/supplyAPI";
import { formatDate, formatINR, formatQty, formatRate, projectLabel, storeLabel, vendorLabel } from "@/components/supply/format";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge } from "@/components/supply/StatusBadge";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div><div className="text-xs text-muted-foreground">{label}</div><div>{children}</div></div>
);

export default function GoodsReceiptDetailPage() {
  const { id } = useParams<{ id: string }>();
  const permissions = useSupplyPermissions();
  const [grn, setGrn] = useState<GoodsReceipt | null>(null);
  const [failed, setFailed] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      setGrn(await supplyAPI.getGoodsReceipt(id));
    } catch (error) {
      toast.error(supplyError(error, "Could not load the goods receipt"));
      setFailed(true);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (failed) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        This goods receipt could not be loaded. <Link href="/dashboard/supply/grns" className="text-[#970E2C] hover:underline">Back to goods receipts</Link>
      </div>
    );
  }
  if (!grn) return <Skeleton className="h-96 w-full" />;

  const cancel = async (reason: string) => {
    try {
      await supplyAPI.cancelGoodsReceipt(grn._id, reason);
      toast.success(`${grn.grnNumber} cancelled`);
      setCancelling(false);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not cancel the goods receipt"));
    }
  };

  const intra = grn.taxType === "INTRA";
  const poId = typeof grn.purchaseOrder === "string" ? grn.purchaseOrder : grn.purchaseOrder._id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Back to goods receipts">
            <Link href="/dashboard/supply/grns"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">{grn.grnNumber}</h2>
              <StatusBadge status={grn.status} />
            </div>
            <p className="text-sm text-muted-foreground">{vendorLabel(grn.vendor)}</p>
          </div>
        </div>
        {permissions.manageProcurement && grn.status === "posted" && (
          <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setCancelling(true)}>
            <XCircle className="h-4 w-4" /> Cancel receipt
          </Button>
        )}
      </div>

      {grn.status === "cancelled" && (
        <div className="rounded-md border bg-muted/40 p-3 text-sm">
          Cancelled by {grn.cancelledBy?.name ?? "—"} on {formatDate(grn.cancelledAt)}: {grn.cancelReason}
        </div>
      )}

      <Card>
        <CardContent className="grid gap-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Receipt date">{formatDate(grn.receiptDate)}</Field>
          <Field label="Purchase order">
            <Link href={`/dashboard/supply/purchase-orders/${poId}`} className="text-[#970E2C] hover:underline">{grn.poNumber}</Link>
          </Field>
          <Field label="Store">{storeLabel(grn.store)}</Field>
          <Field label="Project">{projectLabel(grn.project) || "—"}</Field>
          <Field label="Vendor invoice">{grn.vendorInvoiceNo ? `${grn.vendorInvoiceNo}${grn.vendorInvoiceDate ? ` of ${formatDate(grn.vendorInvoiceDate)}` : ""}` : "—"}</Field>
          <Field label="Challan">{grn.challanNo || "—"}</Field>
          <Field label="Vehicle">{grn.vehicleNo || "—"}</Field>
          <Field label="Posted">{formatDate(grn.createdAt)}{grn.createdBy ? ` by ${grn.createdBy.name}` : ""}</Field>
          {grn.remarks && <div className="sm:col-span-2 lg:col-span-4"><Field label="Remarks">{grn.remarks}</Field></div>}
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
                  <TableHead className="text-right">Received</TableHead>
                  <TableHead className="text-right">Accepted</TableHead>
                  <TableHead className="text-right">Rejected</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead className="text-right">Taxable</TableHead>
                  <TableHead className="text-right">{intra ? "CGST + SGST" : "IGST"}</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {grn.lines.map(line => (
                  <TableRow key={line._id}>
                    <TableCell>
                      <div className="font-medium">{line.item?.code}</div>
                      <div className="text-xs text-muted-foreground">{line.item?.name}</div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(line.receivedQty)} {line.item?.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatQty(line.acceptedQty)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {line.rejectedQty ? formatQty(line.rejectedQty) : "—"}
                      {line.rejectionReason && <div className="text-xs text-muted-foreground">{line.rejectionReason}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatRate(line.rate)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(line.taxableValue)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(line.cgst + line.sgst + line.igst)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(line.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={5} className="text-right font-medium">Totals</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(grn.subtotal)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {intra ? `${formatINR(grn.cgstTotal)} + ${formatINR(grn.sgstTotal)}` : formatINR(grn.igstTotal)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right font-semibold tabular-nums">{formatINR(grn.grandTotal)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
          <p className="pt-3 text-xs text-muted-foreground">
            {grn.journalEntry
              ? `Journal: Dr Inventory ${formatINR(grn.subtotal)}, Dr input GST ${formatINR(grn.taxTotal)}, Cr Accounts Payable ${formatINR(grn.grandTotal)}.`
              : "Nothing was accepted, so no journal was posted."}
            {grn.reversalJournalEntry ? " Reversed on cancellation." : ""}
          </p>
        </CardContent>
      </Card>

      <ReasonDialog
        open={cancelling}
        title={`Cancel ${grn.grnNumber}?`}
        description="Takes the accepted stock back out of the store, reverses the journal and restores the PO's outstanding quantities. Fails if the stock has since been issued."
        confirmLabel="Cancel receipt"
        destructive
        onClose={() => setCancelling(false)}
        onConfirm={cancel}
      />
    </div>
  );
}
