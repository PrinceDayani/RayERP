"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, CircleCheck, Clock, Landmark } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  TYPE_LABELS, complianceAPI, errorMessage, formatDay, formatINR,
  type ComplianceDashboard, type RegisterRow, type Summary
} from "@/lib/api/complianceAPI";
import { ExpiryBadge } from "@/components/compliance/ComplianceBadges";

const none: Summary = { count: 0, amount: 0 };
const add = (...items: Array<Summary | undefined>): Summary =>
  items.reduce<Summary>((sum, s) => ({ count: sum.count + (s?.count || 0), amount: sum.amount + (s?.amount || 0) }), none);

function StatTile({ label, value, detail, icon: Icon, tone }: {
  label: string;
  value: string;
  detail?: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "critical" | "warning";
}) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 p-4">
        <div className={cn(
          "rounded-md p-2",
          tone === "critical" ? "bg-destructive/10 text-destructive"
            : tone === "warning" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
              : "bg-[#970E2C]/10 text-[#970E2C] dark:text-[#E0566F]"
        )}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-xl font-semibold tabular-nums">{value}</p>
          {detail && <p className="truncate text-xs text-muted-foreground">{detail}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

/** Open guarantee amounts per bank: one series, so one hue and no legend; values are labelled. */
function ExposureBars({ banks }: { banks: ComplianceDashboard["exposureByBank"] }) {
  const max = Math.max(...banks.map(b => b.amount), 1);
  return (
    <TooltipProvider delayDuration={100}>
      <ul className="space-y-2.5">
        {banks.map(b => (
          <li key={b.bank}>
            <Tooltip>
              <TooltipTrigger asChild>
                <div className="grid cursor-default grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 rounded-sm py-0.5 hover:bg-muted/50 sm:grid-cols-[minmax(0,14rem)_1fr]">
                  <span className="truncate text-sm">{b.bank}</span>
                  <div className="flex items-center gap-2">
                    <div
                      className="h-3 rounded-r-[4px] bg-[#970E2C] dark:bg-[#E0566F]"
                      style={{ width: `${Math.max((b.amount / max) * 100, 0.5)}%`, maxWidth: "calc(100% - 7rem)" }}
                    />
                    <span className="whitespace-nowrap text-xs tabular-nums text-foreground">{formatINR(b.amount)}</span>
                  </div>
                </div>
              </TooltipTrigger>
              <TooltipContent side="top">
                <p className="font-medium">{b.bank}</p>
                <p className="tabular-nums">{formatINR(b.amount)} across {b.count} guarantee{b.count === 1 ? "" : "s"}</p>
              </TooltipContent>
            </Tooltip>
          </li>
        ))}
      </ul>
    </TooltipProvider>
  );
}

function ExpiryTable({ rows, empty }: { rows: RegisterRow[]; empty: string }) {
  const router = useRouter();
  if (rows.length === 0) return <p className="py-4 text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Type</TableHead>
            <TableHead>Number</TableHead>
            <TableHead>Issuer</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Valid till</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(row => (
            <TableRow
              key={row.key}
              className="cursor-pointer"
              onClick={() => router.push(row.source === "register" ? `/dashboard/compliance/${row._id}` : `/dashboard/tenders/${row.tender?._id}`)}
            >
              <TableCell className="whitespace-nowrap">{TYPE_LABELS[row.type]}</TableCell>
              <TableCell className="font-medium">{row.number || "—"}</TableCell>
              <TableCell>{row.issuer || "—"}</TableCell>
              <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(row.amount)}</TableCell>
              <TableCell className="whitespace-nowrap">
                <div className="flex items-center gap-2">
                  {formatDay(row.validTill)}
                  <ExpiryBadge daysLeft={row.daysLeft} status={row.effectiveStatus} />
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default function ComplianceDashboardPage() {
  const [data, setData] = useState<ComplianceDashboard | null>(null);

  useEffect(() => {
    complianceAPI.dashboard().then(setData).catch(error => toast.error(errorMessage(error, "Could not load the dashboard")));
  }, []);

  if (!data) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  const exposure = data.exposureByBank.reduce((sum, b) => sum + b.amount, 0);
  const held = add(data.byStatus.active, data.byStatus.extended);
  const within30 = add(data.expiryBuckets.within7, data.expiryBuckets.within15, data.expiryBuckets.within30);
  const expired = data.byStatus.expired || none;
  const closed = add(data.byStatus.released, data.byStatus.invoked);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Open bank guarantee exposure"
          value={formatINR(exposure)}
          detail={`${data.exposureByBank.length} bank${data.exposureByBank.length === 1 ? "" : "s"}`}
          icon={Landmark}
        />
        <StatTile
          label="Held (active or extended)"
          value={String(held.count)}
          detail={`${closed.count} released or invoked`}
          icon={CircleCheck}
        />
        <StatTile
          label="Expiring within 30 days"
          value={String(within30.count)}
          detail={`${data.expiryBuckets.within7?.count || 0} within 7 days`}
          icon={Clock}
          tone={within30.count > 0 ? "warning" : undefined}
        />
        <StatTile
          label="Expired, not released"
          value={String(expired.count)}
          detail={expired.amount ? formatINR(expired.amount) : undefined}
          icon={AlertTriangle}
          tone={expired.count > 0 ? "critical" : undefined}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Guarantee exposure by bank</CardTitle>
            <CardDescription>Bank guarantees not yet released or invoked, including tenders&apos; EMD and performance BGs lodged as guarantees.</CardDescription>
          </CardHeader>
          <CardContent>
            {data.exposureByBank.length === 0
              ? <p className="py-4 text-sm text-muted-foreground">No open bank guarantees.</p>
              : <ExposureBars banks={data.exposureByBank} />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Released vs held</CardTitle>
            <CardDescription>All guarantees, policies and registrations by status.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Count</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {([
                    ["Active", data.byStatus.active],
                    ["Extended", data.byStatus.extended],
                    ["Expired, not released", data.byStatus.expired],
                    ["Released", data.byStatus.released],
                    ["Invoked", data.byStatus.invoked],
                  ] as Array<[string, Summary | undefined]>).map(([label, s]) => (
                    <TableRow key={label}>
                      <TableCell>{label}</TableCell>
                      <TableCell className="text-right tabular-nums">{s?.count || 0}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatINR(s?.amount || 0)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Expiring in the next 60 days</CardTitle>
          <CardDescription>Soonest first; alerts go out at 60, 30, 15 and 7 days.</CardDescription>
        </CardHeader>
        <CardContent>
          <ExpiryTable rows={data.upcoming} empty="Nothing expires in the next 60 days." />
        </CardContent>
      </Card>

      {data.expiredUnreleased.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Expired but not released</CardTitle>
            <CardDescription>Get these returned by the beneficiary or extended, then update the status.</CardDescription>
          </CardHeader>
          <CardContent>
            <ExpiryTable rows={data.expiredUnreleased} empty="" />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
