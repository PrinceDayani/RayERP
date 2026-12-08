"use client";

import { useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { CheckCircle2, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import {
  SERVICE_TYPES, plantAPI, plantError,
  type Breakdown, type DueService, type EquipmentRef, type MaintenancePlan, type ServiceRecord
} from "@/lib/api/plantAPI";
import { BreakdownDialog, PlanDialog, ResolveBreakdownDialog, ServiceDialog } from "./MaintenanceDialogs";
import { Pager } from "./Pager";
import { DueBadge, StateBadge, ToneBadge } from "./StatusBadge";
import { SERVICE_LABELS, formatDay, formatINR, formatNumber, meterUnit } from "./format";
import { emptyPage, useLoad } from "./useLookup";
import { usePlantPermissions } from "./usePlantPermissions";

/**
 * Maintenance views for every machine, or for one when `equipment` is given (the machine column
 * is then hidden and dialogs open on that machine). `version` reloads a section when the parent
 * knows data changed; `onChanged` lets the parent react to a change made here, in place of the
 * section's own reload.
 */
interface SectionProps {
  equipment?: EquipmentRef | null;
  version?: number;
  onChanged?: () => void;
}

function SectionCard({ title, description, action, filters, children }: {
  title: string; description: string; action?: React.ReactNode; filters?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-base">{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {filters}
          {action}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Loading() {
  return <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
}

export function MachineCell({ equipment }: { equipment?: { _id: string; code?: string; name?: string } | null }) {
  if (!equipment) return <TableCell>—</TableCell>;
  return (
    <TableCell className="whitespace-nowrap">
      <Link href={`/dashboard/plant/equipment/${equipment._id}`} className="font-medium hover:underline">{equipment.code}</Link>
      <span className="block text-xs text-muted-foreground">{equipment.name}</span>
    </TableCell>
  );
}

function ConfirmDelete({ open, title, description, onCancel, onConfirm }: {
  open: boolean; title: string; description: string; onCancel: () => void; onConfirm: () => Promise<void>;
}) {
  return (
    <AlertDialog open={open} onOpenChange={value => !value && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Delete</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

const every = (plan: { basis: "meter" | "days"; interval: number }, meterType?: string) =>
  plan.basis === "days" ? `${formatNumber(plan.interval, 0)} days` : `${formatNumber(plan.interval, 0)} ${meterUnit(meterType)}`;

// ---- Services due ----

export function DueServicesSection({ equipment, version = 0, onChanged, days = 7 }: SectionProps & { days?: number }) {
  const { canManage } = usePlantPermissions();
  const [horizon, setHorizon] = useState(String(days));
  const [servicing, setServicing] = useState<EquipmentRef | null>(null);
  const { data, reload } = useLoad(
    () => plantAPI.dueServices({ days: Number(horizon), equipment: equipment?._id }),
    `${horizon}:${equipment?._id || ""}:${version}`,
    "Could not load the services due",
    [] as DueService[]
  );
  const changed = () => (onChanged ? onChanged() : reload());

  return (
    <SectionCard
      title="Services due"
      description="Overdue services and those due within the window. Meter-based plans project the date from the last 30 days of use."
      filters={
        <Select value={horizon} onValueChange={setHorizon}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            {["7", "15", "30", "60", "90"].map(d => <SelectItem key={d} value={d}>Within {d} days</SelectItem>)}
          </SelectContent>
        </Select>
      }
    >
      {!data ? <Loading /> : data.length === 0 ? (
        <Empty>No service is overdue or due within {horizon} days.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                {!equipment && <TableHead>Machine</TableHead>}
                <TableHead>Service</TableHead>
                <TableHead>Every</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Status</TableHead>
                {canManage && <TableHead className="text-right">Action</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map(s => {
                const unit = meterUnit(s.equipment.meterType);
                return (
                  <TableRow key={s.planId}>
                    {!equipment && <MachineCell equipment={s.equipment} />}
                    <TableCell className="font-medium">{s.title}</TableCell>
                    <TableCell className="whitespace-nowrap">{every(s, s.equipment.meterType)}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {s.basis === "days" ? formatDay(s.nextDueOn) : (
                        <>
                          at {formatNumber(s.nextDueMeter)} {unit}
                          <span className="block text-xs text-muted-foreground">
                            meter now {formatNumber(s.currentMeter)} {unit}
                            {s.projectedDueOn ? ` · around ${formatDay(s.projectedDueOn)}` : ""}
                          </span>
                        </>
                      )}
                    </TableCell>
                    <TableCell>
                      {s.basis === "meter" && s.state === "overdue"
                        ? <ToneBadge tone="red">{`Overdue by ${formatNumber((s.currentMeter || 0) - (s.nextDueMeter || 0))} ${unit}`}</ToneBadge>
                        : <DueBadge daysLeft={s.daysLeft ?? 0} warnWithin={Number(horizon)} />}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => setServicing(s.equipment)}>Record service</Button>
                      </TableCell>
                    )}
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <ServiceDialog open={!!servicing} fixedEquipment={servicing} onClose={() => setServicing(null)} onSaved={() => { setServicing(null); changed(); }} />
    </SectionCard>
  );
}

// ---- Plans ----

export function PlansSection({ equipment, version = 0, onChanged }: SectionProps) {
  const { canManage } = usePlantPermissions();
  const [active, setActive] = useState("true");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<MaintenancePlan | "new" | null>(null);
  const [deleting, setDeleting] = useState<MaintenancePlan | null>(null);
  const params = { equipment: equipment?._id, active, page };
  const { data, reload } = useLoad(
    () => plantAPI.listPlans(params),
    `${JSON.stringify(params)}:${version}`,
    "Could not load maintenance plans",
    emptyPage<MaintenancePlan>()
  );
  const changed = () => (onChanged ? onChanged() : reload());

  const remove = async () => {
    if (!deleting) return;
    try {
      await plantAPI.deletePlan(deleting._id);
      toast.success("Plan deleted");
      changed();
    } catch (error) {
      toast.error(plantError(error, "Could not delete the plan"));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <SectionCard
      title="Maintenance plans"
      description="Preventive service every so many meter hours (or km) or days."
      filters={
        <Select value={active} onValueChange={v => { setActive(v); setPage(1); }}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="true">Active</SelectItem>
            <SelectItem value="false">Inactive</SelectItem>
            <SelectItem value="all">All plans</SelectItem>
          </SelectContent>
        </Select>
      }
      action={canManage && (
        <Button size="sm" className="gap-1.5" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" /> New plan
        </Button>
      )}
    >
      {!data ? <Loading /> : data.items.length === 0 ? (
        <Empty>No maintenance plans{active === "false" ? " are inactive" : ""}.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  {!equipment && <TableHead>Machine</TableHead>}
                  <TableHead>Service</TableHead>
                  <TableHead>Every</TableHead>
                  <TableHead>Last done</TableHead>
                  <TableHead>Next due</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map(p => {
                  const unit = meterUnit(p.equipment?.meterType);
                  return (
                    <TableRow key={p._id}>
                      {!equipment && <MachineCell equipment={p.equipment} />}
                      <TableCell>
                        <span className="font-medium">{p.title}</span>
                        {p.notes && <span className="block max-w-[260px] truncate text-xs text-muted-foreground">{p.notes}</span>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{every(p, p.equipment?.meterType)}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm">
                        {p.lastDoneOn ? formatDay(p.lastDoneOn) : "—"}
                        {p.basis === "meter" && p.lastDoneMeter !== undefined && (
                          <span className="block text-xs text-muted-foreground">at {formatNumber(p.lastDoneMeter)} {unit}</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">
                        {p.basis === "days" ? formatDay(p.nextDueOn) : p.nextDueMeter !== null && p.nextDueMeter !== undefined ? `at ${formatNumber(p.nextDueMeter)} ${unit}` : "—"}
                      </TableCell>
                      <TableCell>{p.active ? <ToneBadge tone="blue">Active</ToneBadge> : <ToneBadge tone="grey">Inactive</ToneBadge>}</TableCell>
                      {canManage && (
                        <TableCell className="whitespace-nowrap text-right">
                          <Button variant="ghost" size="icon" aria-label="Edit plan" onClick={() => setEditing(p)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Delete plan" onClick={() => setDeleting(p)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={setPage} />
        </>
      )}
      <PlanDialog
        open={!!editing}
        plan={editing === "new" ? null : editing}
        fixedEquipment={equipment}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); changed(); }}
      />
      <ConfirmDelete
        open={!!deleting}
        title={`Delete the plan "${deleting?.title || ""}"?`}
        description="A plan that service records refer to cannot be deleted; mark it inactive instead."
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </SectionCard>
  );
}

// ---- Service records ----

export function ServicesSection({ equipment, version = 0, onChanged }: SectionProps) {
  const { canManage } = usePlantPermissions();
  const [type, setType] = useState("all");
  const [page, setPage] = useState(1);
  const [recording, setRecording] = useState(false);
  const [deleting, setDeleting] = useState<ServiceRecord | null>(null);
  const params = { equipment: equipment?._id, type, page };
  const { data, reload } = useLoad(
    () => plantAPI.listServices(params),
    `${JSON.stringify(params)}:${version}`,
    "Could not load service records",
    emptyPage<ServiceRecord>()
  );
  const changed = () => (onChanged ? onChanged() : reload());

  const remove = async () => {
    if (!deleting) return;
    try {
      await plantAPI.deleteService(deleting._id);
      toast.success("Service record deleted");
      changed();
    } catch (error) {
      toast.error(plantError(error, "Could not delete the service record"));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <SectionCard
      title="Service records"
      description="Services, repairs and inspections carried out, with their cost and next due."
      filters={
        <Select value={type} onValueChange={v => { setType(v); setPage(1); }}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {SERVICE_TYPES.map(t => <SelectItem key={t} value={t}>{SERVICE_LABELS[t]}</SelectItem>)}
          </SelectContent>
        </Select>
      }
      action={canManage && (
        <Button size="sm" className="gap-1.5" onClick={() => setRecording(true)}>
          <Plus className="h-4 w-4" /> Record service
        </Button>
      )}
    >
      {!data ? <Loading /> : data.items.length === 0 ? (
        <Empty>No service records{type !== "all" ? " of this type" : ""}.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  {!equipment && <TableHead>Machine</TableHead>}
                  <TableHead>Type</TableHead>
                  <TableHead>Work done</TableHead>
                  <TableHead className="text-right">Meter</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Next due</TableHead>
                  {canManage && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map(s => {
                  const unit = meterUnit(s.equipment?.meterType);
                  const nextDue = [s.nextDueOn ? formatDay(s.nextDueOn) : "", s.nextDueMeter != null ? `${formatNumber(s.nextDueMeter)} ${unit}` : ""].filter(Boolean).join(" · ");
                  return (
                    <TableRow key={s._id}>
                      <TableCell className="whitespace-nowrap">{formatDay(s.date)}</TableCell>
                      {!equipment && <MachineCell equipment={s.equipment} />}
                      <TableCell className="whitespace-nowrap">{SERVICE_LABELS[s.type]}</TableCell>
                      <TableCell className="max-w-[260px]">
                        <span className="line-clamp-2 text-sm">{s.description || "—"}</span>
                        {s.plan && <span className="block text-xs text-muted-foreground">Plan: {s.plan.title}</span>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">
                        {s.meterReading !== undefined && s.meterReading !== null ? `${formatNumber(s.meterReading)} ${unit}` : "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(s.cost)}</TableCell>
                      <TableCell className="max-w-[160px] truncate text-sm">{s.vendor?.name || s.vendorName || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm">{nextDue || "—"}</TableCell>
                      {canManage && (
                        <TableCell className="text-right">
                          {!s.plan && (
                            <Button variant="ghost" size="icon" aria-label="Delete service record" onClick={() => setDeleting(s)}>
                              <Trash2 className="h-4 w-4 text-destructive" />
                            </Button>
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={setPage} />
        </>
      )}
      <ServiceDialog open={recording} fixedEquipment={equipment} onClose={() => setRecording(false)} onSaved={() => { setRecording(false); changed(); }} />
      <ConfirmDelete
        open={!!deleting}
        title={`Delete the service record of ${deleting ? formatDay(deleting.date) : ""}?`}
        description="Records linked to a plan cannot be deleted, as they moved the plan's due date."
        onCancel={() => setDeleting(null)}
        onConfirm={remove}
      />
    </SectionCard>
  );
}

// ---- Breakdown register ----

export function BreakdownsSection({ equipment, version = 0, onChanged }: SectionProps) {
  const { canManage, canLog } = usePlantPermissions();
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [reporting, setReporting] = useState(false);
  const [resolving, setResolving] = useState<Breakdown | null>(null);
  const params = { equipment: equipment?._id, status, page };
  const { data, reload } = useLoad(
    () => plantAPI.listBreakdowns(params),
    `${JSON.stringify(params)}:${version}`,
    "Could not load breakdowns",
    emptyPage<Breakdown>()
  );
  const changed = () => (onChanged ? onChanged() : reload());

  return (
    <SectionCard
      title="Breakdown register"
      description="An open breakdown holds the machine in breakdown status until it is resolved."
      filters={
        <Select value={status} onValueChange={v => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All</SelectItem>
            <SelectItem value="open">Open</SelectItem>
            <SelectItem value="resolved">Resolved</SelectItem>
          </SelectContent>
        </Select>
      }
      action={canLog && (
        <Button size="sm" className="gap-1.5" onClick={() => setReporting(true)}>
          <Plus className="h-4 w-4" /> Report breakdown
        </Button>
      )}
    >
      {!data ? <Loading /> : data.items.length === 0 ? (
        <Empty>No breakdowns{status !== "all" ? ` are ${status}` : " recorded"}.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reported</TableHead>
                  {!equipment && <TableHead>Machine</TableHead>}
                  <TableHead>Project</TableHead>
                  <TableHead>What happened</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Resolution</TableHead>
                  <TableHead className="text-right">Repair cost</TableHead>
                  {canManage && <TableHead className="text-right">Action</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map(b => (
                  <TableRow key={b._id}>
                    <TableCell className="whitespace-nowrap">
                      {formatDay(b.reportedOn)}
                      {b.reportedBy && <span className="block text-xs text-muted-foreground">{b.reportedBy.name}</span>}
                    </TableCell>
                    {!equipment && <MachineCell equipment={b.equipment} />}
                    <TableCell className="max-w-[160px] truncate">{b.project?.name || "—"}</TableCell>
                    <TableCell className="max-w-[260px]">
                      <span className="line-clamp-2 text-sm">{b.description}</span>
                      {b.cause && <span className="block text-xs text-muted-foreground">Cause: {b.cause}</span>}
                    </TableCell>
                    <TableCell><StateBadge state={b.status} /></TableCell>
                    <TableCell className="max-w-[240px] text-sm">
                      {b.status === "resolved" ? (
                        <>
                          {formatDay(b.resolvedOn)}
                          {b.resolution && <span className="block line-clamp-2 text-xs text-muted-foreground">{b.resolution}</span>}
                        </>
                      ) : "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      {b.repairCost !== undefined && b.repairCost !== null ? formatINR(b.repairCost) : "—"}
                    </TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        {b.status === "open" && (
                          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setResolving(b)}>
                            <CheckCircle2 className="h-4 w-4" /> Resolve
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={setPage} />
        </>
      )}
      <BreakdownDialog open={reporting} fixedEquipment={equipment} onClose={() => setReporting(false)} onSaved={() => { setReporting(false); changed(); }} />
      <ResolveBreakdownDialog breakdown={resolving} onClose={() => setResolving(null)} onSaved={() => { setResolving(null); changed(); }} />
    </SectionCard>
  );
}
