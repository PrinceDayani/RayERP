"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Award, Ban, ClipboardEdit, Pencil, Send } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supplyAPI, supplyError, type Rfq, type VendorQuote } from "@/lib/api/supplyAPI";
import { formatDate, formatQty, PO_STATUS_LABELS, projectLabel, RFQ_STATUS_LABELS, vendorLabel } from "@/components/supply/format";
import { ComparisonTable } from "@/components/supply/ComparisonTable";
import { QuoteDialog } from "@/components/supply/QuoteDialog";
import { AwardDialog } from "@/components/supply/AwardDialog";
import { RfqFormDialog } from "@/components/supply/RfqFormDialog";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { StatusBadge } from "@/components/supply/StatusBadge";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

const OPEN = ["draft", "sent", "quoted"];

export default function RfqDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const permissions = useSupplyPermissions();
  const [rfq, setRfq] = useState<Rfq | null>(null);
  const [failed, setFailed] = useState(false);
  const [editing, setEditing] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [awarding, setAwarding] = useState(false);
  const [confirm, setConfirm] = useState<"send" | "cancel" | null>(null);
  const [removingQuote, setRemovingQuote] = useState<VendorQuote | null>(null);

  const load = useCallback(async () => {
    try {
      setRfq(await supplyAPI.getRfq(id));
    } catch (error) {
      toast.error(supplyError(error, "Could not load the RFQ"));
      setFailed(true);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (failed) {
    return (
      <div className="py-10 text-center text-sm text-muted-foreground">
        This RFQ could not be loaded. <Link href="/dashboard/supply/rfqs" className="text-[#970E2C] hover:underline">Back to RFQs</Link>
      </div>
    );
  }
  if (!rfq) return <Skeleton className="h-96 w-full" />;

  const manage = permissions.manageProcurement;
  const open = OPEN.includes(rfq.status);
  const canAward = manage && rfq.quotes.length > 0 &&
    (["sent", "quoted"].includes(rfq.status) || (rfq.status === "awarded" && rfq.purchaseOrder?.status === "cancelled"));

  const runConfirm = async () => {
    try {
      if (confirm === "send") await supplyAPI.sendRfq(rfq._id);
      else await supplyAPI.cancelRfq(rfq._id);
      toast.success(confirm === "send" ? "Marked as sent" : "RFQ cancelled");
      setConfirm(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not update the RFQ"));
    }
  };

  const removeQuote = async () => {
    if (!removingQuote) return;
    try {
      await supplyAPI.deleteQuote(rfq._id, removingQuote._id);
      toast.success("Quote removed");
      setRemovingQuote(null);
      load();
    } catch (error) {
      toast.error(supplyError(error, "Could not remove the quote"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" aria-label="Back to RFQs">
            <Link href="/dashboard/supply/rfqs"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-semibold">{rfq.rfqNumber}</h2>
              <StatusBadge status={rfq.status} label={RFQ_STATUS_LABELS[rfq.status]} />
            </div>
            {rfq.title && <p className="text-sm text-muted-foreground">{rfq.title}</p>}
          </div>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            {open && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" /> Edit
              </Button>
            )}
            {rfq.status === "draft" && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setConfirm("send")} disabled={!rfq.vendors.length}>
                <Send className="h-4 w-4" /> Mark sent
              </Button>
            )}
            {open && rfq.vendors.length > 0 && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setQuoting(true)}>
                <ClipboardEdit className="h-4 w-4" /> Record quote
              </Button>
            )}
            {canAward && (
              <Button size="sm" className="gap-1.5" onClick={() => setAwarding(true)}>
                <Award className="h-4 w-4" /> Award
              </Button>
            )}
            {open && (
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setConfirm("cancel")}>
                <Ban className="h-4 w-4" /> Cancel RFQ
              </Button>
            )}
          </div>
        )}
      </div>

      <Card>
        <CardContent className="grid gap-4 p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <div><div className="text-xs text-muted-foreground">Project</div>{projectLabel(rfq.project) || "—"}</div>
          <div><div className="text-xs text-muted-foreground">Delivery store</div>{rfq.deliveryStore ? `${rfq.deliveryStore.code} · ${rfq.deliveryStore.name}` : "—"}</div>
          <div><div className="text-xs text-muted-foreground">Required by</div>{formatDate(rfq.requiredBy)}</div>
          <div><div className="text-xs text-muted-foreground">Created</div>{formatDate(rfq.createdAt)}{rfq.createdBy ? ` by ${rfq.createdBy.name}` : ""}</div>
          {rfq.sentAt && <div><div className="text-xs text-muted-foreground">Sent</div>{formatDate(rfq.sentAt)}</div>}
          {rfq.awardedVendor && (
            <div className="sm:col-span-2">
              <div className="text-xs text-muted-foreground">Awarded to</div>
              {vendorLabel(rfq.awardedVendor)} on {formatDate(rfq.awardedAt)}
              {rfq.purchaseOrder && (
                <>
                  {" · "}
                  <Link href={`/dashboard/supply/purchase-orders/${rfq.purchaseOrder._id}`} className="text-[#970E2C] hover:underline">
                    {rfq.purchaseOrder.poNumber}
                  </Link>
                  {" "}({PO_STATUS_LABELS[rfq.purchaseOrder.status]})
                </>
              )}
            </div>
          )}
          {rfq.terms && <div className="sm:col-span-2 lg:col-span-4"><div className="text-xs text-muted-foreground">Terms</div><p className="whitespace-pre-wrap">{rfq.terms}</p></div>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Quote comparison</CardTitle>
          <CardDescription>
            Landed rate is the rate plus GST. Green marks the lowest landed rate on each line and the lowest total among vendors who quoted every line.
            {rfq.vendors.length > 0 && ` Asked: ${rfq.vendors.map(v => v.company || v.name).join(", ")}.`}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ComparisonTable rfq={rfq} onRemoveQuote={manage && ["sent", "quoted"].includes(rfq.status) ? setRemovingQuote : undefined} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Lines</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead>From material request</TableHead>
                  <TableHead>Remarks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rfq.lines.map(line => {
                  const mrItem = line.materialRequest && line.mrLine !== undefined ? line.materialRequest.items[line.mrLine] : undefined;
                  return (
                    <TableRow key={line._id}>
                      <TableCell>
                        <div className="font-medium">{line.item.code}</div>
                        <div className="text-xs text-muted-foreground">{line.item.name}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(line.quantity)} {line.item.unit}</TableCell>
                      <TableCell>
                        {line.materialRequest ? (
                          <span className="text-sm">
                            {mrItem ? `${mrItem.name} · ${formatQty(mrItem.quantity)} ${mrItem.unit ?? ""}` : "Request"}
                            <span className="text-xs text-muted-foreground"> (raised {formatDate(line.materialRequest.createdAt)})</span>
                          </span>
                        ) : "—"}
                      </TableCell>
                      <TableCell>{line.remarks || "—"}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <RfqFormDialog open={editing} rfq={rfq} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />
      {quoting && <QuoteDialog open={quoting} rfq={rfq} onClose={() => setQuoting(false)} onSaved={() => { setQuoting(false); load(); }} />}
      {awarding && (
        <AwardDialog
          open={awarding}
          rfq={rfq}
          onClose={() => setAwarding(false)}
          onAwarded={po => { setAwarding(false); router.push(`/dashboard/supply/purchase-orders/${po._id}`); }}
        />
      )}
      <ReasonDialog
        open={!!confirm}
        title={confirm === "send" ? "Mark RFQ as sent?" : "Cancel this RFQ?"}
        description={confirm === "send"
          ? "Records that the RFQ has gone to the listed vendors. Quotes can still be recorded and vendors added."
          : "A cancelled RFQ can no longer be quoted or awarded. Its material request lines can be sourced again."}
        confirmLabel={confirm === "send" ? "Mark sent" : "Cancel RFQ"}
        ask="none"
        destructive={confirm === "cancel"}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirm}
      />
      <ReasonDialog
        open={!!removingQuote}
        title="Remove this quote?"
        description={`The quote from ${removingQuote ? vendorLabel(removingQuote.vendor) : "this vendor"} is deleted from the comparison.`}
        confirmLabel="Remove quote"
        ask="none"
        destructive
        onClose={() => setRemovingQuote(null)}
        onConfirm={removeQuote}
      />
    </div>
  );
}
