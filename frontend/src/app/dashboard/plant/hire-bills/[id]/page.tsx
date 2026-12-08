"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, BookCheck, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { plantAPI, plantError, type HireBill } from "@/lib/api/plantAPI";
import { HireBillBreakdown } from "@/components/plant/HireBillDialog";
import { ReasonDialog } from "@/components/plant/ReasonDialog";
import { StateBadge } from "@/components/plant/StatusBadge";
import { formatDay, formatINR, formatNumber, meterUnit } from "@/components/plant/format";
import { usePlantPermissions } from "@/components/plant/usePlantPermissions";

type EntryRef = { _id: string; entryNumber: string } | string | null | undefined;

function JournalLink({ entry }: { entry: EntryRef }) {
  if (!entry || typeof entry === "string") return <>—</>;
  return <Link href={`/dashboard/finance/journal-entry/${entry._id}`} className="hover:underline">{entry.entryNumber}</Link>;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

const when = (value?: string) => (value ? new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "");

export default function HireBillPage() {
  const { id } = useParams<{ id: string }>();
  const { canApprove } = usePlantPermissions();
  // undefined while loading, null when it could not be loaded
  const [bill, setBill] = useState<HireBill | null | undefined>(undefined);
  const [confirmPost, setConfirmPost] = useState(false);
  const [posting, setPosting] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      setBill(await plantAPI.getHireBill(id));
    } catch (error) {
      toast.error(plantError(error, "Could not load the hire bill"));
      setBill(prev => prev ?? null);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const post = async () => {
    setPosting(true);
    try {
      await plantAPI.postHireBill(id);
      toast.success("Bill posted to the ledger");
      await load();
    } catch (error) {
      toast.error(plantError(error, "Could not post the bill"));
    } finally {
      setPosting(false);
      setConfirmPost(false);
    }
  };

  if (bill === undefined) return <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (bill === null) {
    return (
      <Card>
        <CardContent className="space-y-3 py-10 text-center">
          <p className="text-sm text-muted-foreground">This hire bill could not be found.</p>
          <Button variant="outline" asChild><Link href="/dashboard/plant/hire-bills">Back to hire bills</Link></Button>
        </CardContent>
      </Card>
    );
  }

  const unit = meterUnit(bill.equipment?.meterType);

  return (
    <div className="space-y-4">
      <Link href="/dashboard/plant/hire-bills" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Hire bills
      </Link>

      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-lg">{bill.billNumber}</CardTitle>
              <StateBadge state={bill.status} />
            </div>
            <CardDescription>
              {bill.vendor?.name} · {bill.equipment?.code} {bill.equipment?.name} · {formatDay(bill.periodFrom)} to {formatDay(bill.periodTo)}
            </CardDescription>
          </div>
          {canApprove && bill.status !== "cancelled" && (
            <div className="flex flex-wrap gap-2">
              {bill.status === "draft" && (
                <Button size="sm" className="gap-1.5" onClick={() => setConfirmPost(true)}>
                  <BookCheck className="h-4 w-4" /> Post to ledger
                </Button>
              )}
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setCancelling(true)}>
                <XCircle className="h-4 w-4" /> Cancel bill
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            <Detail label="Bill date">{formatDay(bill.billDate)}</Detail>
            <Detail label="Vendor invoice">
              {bill.vendorInvoiceNumber || "—"}{bill.vendorInvoiceDate ? ` · ${formatDay(bill.vendorInvoiceDate)}` : ""}
            </Detail>
            <Detail label="Drafted by">{bill.createdBy?.name || "—"}</Detail>
            <Detail label="Journal entry"><JournalLink entry={bill.journalEntry} /></Detail>
            {bill.postedAt && <Detail label="Posted">{bill.postedBy?.name || "—"} · {when(bill.postedAt)}</Detail>}
            {bill.status === "cancelled" && (
              <>
                <Detail label="Cancelled">{bill.cancelledBy?.name || "—"} · {when(bill.cancelledAt)}</Detail>
                <Detail label="Reason">{bill.cancelReason || "—"}</Detail>
                <Detail label="Reversal entry"><JournalLink entry={bill.reversalEntry} /></Detail>
              </>
            )}
          </dl>
          {bill.notes && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{bill.notes}</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Charges by project</CardTitle>
          <CardDescription>
            Posting debits Plant and Machinery Hire per project and Input GST, and credits Accounts Payable with the total.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <HireBillBreakdown bill={bill} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Daily logs on this bill</CardTitle>
          <CardDescription>
            {bill.status === "cancelled" ? "Cancelling released these logs for billing again." : "These approved logs are reserved for this bill and cannot be billed again."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!bill.logs?.length ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              No logs: the bill charges only the minimum billing for days on hire.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Date</TableHead>
                    <TableHead>Project</TableHead>
                    <TableHead className="text-right">Meter</TableHead>
                    <TableHead className="text-right">Working</TableHead>
                    <TableHead className="text-right">Idle</TableHead>
                    <TableHead className="text-right">Breakdown</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bill.logs.map(log => (
                    <TableRow key={log._id}>
                      <TableCell className="whitespace-nowrap">{formatDay(log.date)}</TableCell>
                      <TableCell>{log.project?.name || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums text-xs text-muted-foreground">
                        {formatNumber(log.meterStart)}–{formatNumber(log.meterEnd)} {unit}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(log.workingHours)} h</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(log.idleHours)} h</TableCell>
                      <TableCell className="text-right tabular-nums">{formatNumber(log.breakdownHours)} h</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmPost} onOpenChange={setConfirmPost}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Post {bill.billNumber} for {formatINR(bill.totalAmount)}?</AlertDialogTitle>
            <AlertDialogDescription>
              This books the hire charge to each project and the input GST, and records {formatINR(bill.totalAmount)} payable to {bill.vendor?.name}.
              A posted bill can only be undone by cancelling it, which reverses the entry.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={posting}>Back</AlertDialogCancel>
            <AlertDialogAction onClick={e => { e.preventDefault(); post(); }} disabled={posting} className="gap-2">
              {posting && <Loader2 className="h-4 w-4 animate-spin" />}
              Post
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ReasonDialog
        open={cancelling}
        title={`Cancel ${bill.billNumber}`}
        description={bill.status === "posted"
          ? "The ledger entry is reversed and the logs become free to bill again."
          : "The draft is cancelled and its logs become free to bill again."}
        confirmLabel="Cancel bill"
        onClose={() => setCancelling(false)}
        onConfirm={async reason => {
          try {
            await plantAPI.cancelHireBill(id, reason);
            toast.success("Bill cancelled");
            setCancelling(false);
            await load();
          } catch (error) {
            toast.error(plantError(error, "Could not cancel the bill"));
          }
        }}
      />
    </div>
  );
}
