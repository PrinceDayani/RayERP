"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, ClipboardCheck, Pencil } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/hooks/usePermissions";
import { Field } from "@/components/quality/common";
import { InspectionTypeBadge, ItpStatusBadge } from "@/components/quality/QualityBadges";
import { ItpFormDialog } from "@/components/quality/ItpFormDialog";
import { InspectionFormDialog } from "@/components/quality/InspectionFormDialog";
import { errorMessage, formatDay, qualityAPI, type Itp } from "@/lib/api/qualityAPI";

export default function ItpDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("quality.manage");
  const canInspect = hasPermission("quality.inspect");

  const [itp, setItp] = useState<Itp | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [requestFor, setRequestFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setItp(await qualityAPI.itp(id));
    } catch (error: any) {
      if (error?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the ITP"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This ITP does not exist or is outside your projects. <Link href="/dashboard/quality/itps" className="text-[#970E2C] underline">Back to ITPs</Link>
        </CardContent>
      </Card>
    );
  }
  if (!itp) return <Skeleton className="h-96 w-full" />;

  const active = itp.status === "active";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/quality/itps" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> ITPs
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{itp.itpNumber} · {itp.title}</h2>
            <ItpStatusBadge status={itp.status} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href={`/dashboard/quality/inspections?itp=${itp._id}`}>Inspections</Link>
          </Button>
          {canManage && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Details</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Project">
              {itp.project && <Link href={`/dashboard/projects/${itp.project._id}`} className="text-[#970E2C] hover:underline">{itp.project.name}</Link>}
            </Field>
            <Field label="Activity">{itp.activity}</Field>
            <Field label="Specification">{itp.specification}</Field>
            <Field label="BOQ item">{itp.boqItem && `${itp.boqItem.itemCode} · ${itp.boqItem.description}`}</Field>
            <Field label="Created">{`${itp.createdBy?.name ?? ""} · ${formatDay(itp.createdAt)}`}</Field>
            <Field label="Last updated">{`${itp.updatedBy?.name ?? ""} · ${formatDay(itp.updatedAt)}`}</Field>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Checkpoints</CardTitle>
          <CardDescription>
            {active ? "Request an inspection against a checkpoint." : "Inspections can be requested once the plan is active."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {itp.checkpoints.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No checkpoints yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">#</TableHead>
                    <TableHead>Checkpoint</TableHead>
                    <TableHead>Acceptance criteria</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Responsible</TableHead>
                    <TableHead className="text-right">Inspections</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {itp.checkpoints.map((c, i) => {
                    const counts = c._id ? itp.inspections?.[c._id] : undefined;
                    return (
                      <TableRow key={c._id ?? i}>
                        <TableCell className="tabular-nums">{c.sequence ?? i + 1}</TableCell>
                        <TableCell className="font-medium">
                          {c.name}
                          {c.reference && <div className="text-xs text-muted-foreground">{c.reference}</div>}
                        </TableCell>
                        <TableCell className="max-w-[320px] whitespace-pre-wrap text-sm">{c.acceptanceCriteria}</TableCell>
                        <TableCell><InspectionTypeBadge type={c.inspectionType} /></TableCell>
                        <TableCell>{c.responsibleParty}</TableCell>
                        <TableCell className="whitespace-nowrap text-right text-xs tabular-nums">
                          {counts ? (
                            <span title="Pending · approved · rejected">
                              {counts.total} ({counts.pending} pending, {counts.approved} approved, {counts.rejected} rejected)
                            </span>
                          ) : "0"}
                        </TableCell>
                        <TableCell className="text-right">
                          {canInspect && active && c._id && (
                            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setRequestFor(c._id!)}>
                              <ClipboardCheck className="h-4 w-4" /> Request
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <ItpFormDialog open={editing} itp={itp} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />
      <InspectionFormDialog
        open={!!requestFor}
        itp={itp}
        checkpointId={requestFor ?? undefined}
        onClose={() => setRequestFor(null)}
        onSaved={saved => { setRequestFor(null); router.push(`/dashboard/quality/inspections/${saved._id}`); }}
      />
    </div>
  );
}
