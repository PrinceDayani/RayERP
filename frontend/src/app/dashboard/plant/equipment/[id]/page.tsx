"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { AlertTriangle, ArrowLeft, ChevronDown, Loader2, Pencil, Plus, Trash2, Truck, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import {
  plantAPI, plantError, type Deployment, type Equipment, type EquipmentLog, type EquipmentRef
} from "@/lib/api/plantAPI";
import { DeployDialog } from "@/components/plant/DeployDialog";
import { DocumentsPanel } from "@/components/plant/DocumentsPanel";
import { EquipmentFormDialog } from "@/components/plant/EquipmentFormDialog";
import { LogFormDialog } from "@/components/plant/LogFormDialog";
import { LogTable } from "@/components/plant/LogTable";
import { BreakdownDialog } from "@/components/plant/MaintenanceDialogs";
import { BreakdownsSection, DueServicesSection, PlansSection, ServicesSection } from "@/components/plant/MaintenanceSections";
import { Pager } from "@/components/plant/Pager";
import { EquipmentStatusBadge, StateBadge } from "@/components/plant/StatusBadge";
import {
  CATEGORY_LABELS, RATE_LABELS, UNIT_LABELS, formatDay, formatINR, formatNumber, meterUnit, todayLocal
} from "@/components/plant/format";
import { emptyPage, useLoad } from "@/components/plant/useLookup";
import { useLogActions } from "@/components/plant/useLogActions";
import { usePlantPermissions } from "@/components/plant/usePlantPermissions";

interface TabProps {
  equipment: Equipment;
  version: number;
  onChanged: () => void;
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-medium">{children || "—"}</dd>
    </div>
  );
}

// ---- Deployments ----

function DeploymentsTab({ equipment, version, onChanged }: TabProps) {
  const { canManage } = usePlantPermissions();
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Deployment | null>(null);
  const [releasing, setReleasing] = useState<Deployment | null>(null);
  const [releaseOn, setReleaseOn] = useState(todayLocal());
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<Deployment | null>(null);
  const { data } = useLoad(
    () => plantAPI.listDeployments({ equipment: equipment._id, page }),
    `${equipment._id}:${page}:${version}`,
    "Could not load deployments",
    emptyPage<Deployment>()
  );

  const release = async () => {
    if (!releasing) return;
    setBusy(true);
    try {
      await plantAPI.release(releasing._id, releaseOn);
      toast.success("Deployment released");
      setReleasing(null);
      onChanged();
    } catch (error) {
      toast.error(plantError(error, "Could not release the deployment"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await plantAPI.deleteDeployment(deleting._id);
      toast.success("Deployment deleted");
      onChanged();
    } catch (error) {
      toast.error(plantError(error, "Could not delete the deployment"));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <Card>
      <CardContent className="pt-6">
        {!data ? (
          <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : data.items.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">This machine has not been deployed to a project yet.</p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Site</TableHead>
                    <TableHead>From</TableHead>
                    <TableHead>To</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Deployed by</TableHead>
                    {canManage && <TableHead className="text-right">Actions</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map(d => (
                    <TableRow key={d._id}>
                      <TableCell className="font-medium">{d.project?.name}</TableCell>
                      <TableCell className="max-w-[180px] truncate">{d.site || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">{formatDay(d.fromDate)}</TableCell>
                      <TableCell className="whitespace-nowrap">{d.toDate ? formatDay(d.toDate) : "Open-ended"}</TableCell>
                      <TableCell><StateBadge state={d.status} /></TableCell>
                      <TableCell className="text-sm">
                        {d.deployedBy?.name || "—"}
                        {d.releasedBy && <span className="block text-xs text-muted-foreground">Released by {d.releasedBy.name}</span>}
                      </TableCell>
                      {canManage && (
                        <TableCell className="whitespace-nowrap text-right">
                          {d.status === "active" && (
                            <Button variant="outline" size="sm" className="mr-1 gap-1.5"
                              onClick={() => { setReleaseOn(todayLocal() < d.fromDate ? d.fromDate : todayLocal()); setReleasing(d); }}>
                              <Undo2 className="h-4 w-4" /> Release
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" aria-label="Edit deployment" onClick={() => setEditing(d)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" aria-label="Delete deployment" onClick={() => setDeleting(d)}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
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
      </CardContent>

      <DeployDialog
        open={!!editing}
        equipmentId={equipment._id}
        equipmentLabel={equipment.code}
        deployment={editing}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); onChanged(); }}
      />
      <Dialog open={!!releasing} onOpenChange={open => !open && setReleasing(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Release from {releasing?.project?.name}</DialogTitle>
            <DialogDescription>The deployment ends on this day. Logs after it are refused.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="release-on">Last day on site</Label>
            <Input id="release-on" type="date" min={releasing?.fromDate} value={releaseOn} onChange={e => setReleaseOn(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setReleasing(null)}>Cancel</Button>
            <Button onClick={release} disabled={busy || !releaseOn} className="gap-2">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Release
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!deleting} onOpenChange={open => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the deployment to {deleting?.project?.name}?</AlertDialogTitle>
            <AlertDialogDescription>Only a deployment with no daily logs can be deleted; otherwise release it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ---- Daily logs ----

function LogsTab({ equipment, version, onChanged }: TabProps) {
  const { canLog } = usePlantPermissions();
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const { data } = useLoad(
    () => plantAPI.listLogs({ equipment: equipment._id, status, page }),
    `${equipment._id}:${status}:${page}:${version}`,
    "Could not load daily logs",
    emptyPage<EquipmentLog>()
  );
  const { actions, dialogs } = useLogActions(onChanged);
  const machine: EquipmentRef = { _id: equipment._id, code: equipment.code, name: equipment.name, meterType: equipment.meterType, category: equipment.category };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-3">
        <Select value={status} onValueChange={v => { setStatus(v); setPage(1); }}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All logs</SelectItem>
            <SelectItem value="submitted">Submitted</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
          </SelectContent>
        </Select>
        {canLog && equipment.status !== "disposed" && (
          <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" /> Add log
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {!data ? (
          <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : data.items.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No daily logs{status !== "all" ? ` are ${status}` : " recorded"} for this machine.</p>
        ) : (
          <>
            <LogTable logs={data.items} actions={actions} hideMachine />
            <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={setPage} />
          </>
        )}
      </CardContent>
      <LogFormDialog open={adding} fixedEquipment={machine} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); onChanged(); }} />
      {dialogs}
    </Card>
  );
}

// ---- Page ----

export default function EquipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { canManage, canLog } = usePlantPermissions();
  // undefined while loading, null when it could not be loaded
  const [equipment, setEquipment] = useState<Equipment | null | undefined>(undefined);
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(false);
  const [deploying, setDeploying] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [disposing, setDisposing] = useState(false);

  const load = useCallback(async () => {
    try {
      setEquipment(await plantAPI.getEquipment(id));
    } catch (error) {
      toast.error(plantError(error, "Could not load the machine"));
      setEquipment(prev => prev ?? null);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  // Deployments, logs and breakdowns change the machine's status and readings: reload both.
  const refresh = useCallback(() => {
    setVersion(v => v + 1);
    load();
  }, [load]);

  const changeStatus = async (status: "available" | "under-maintenance" | "disposed") => {
    try {
      await plantAPI.setStatus(id, status);
      toast.success(status === "available" ? "Back in service" : status === "disposed" ? "Marked as disposed" : "Marked as under maintenance");
      refresh();
    } catch (error) {
      toast.error(plantError(error, "Could not change the status"));
    }
  };

  if (equipment === undefined) {
    return <div className="space-y-4"><Skeleton className="h-48" /><Skeleton className="h-64" /></div>;
  }
  if (equipment === null) {
    return (
      <Card>
        <CardContent className="space-y-3 py-10 text-center">
          <p className="text-sm text-muted-foreground">This machine could not be found.</p>
          <Button variant="outline" asChild><Link href="/dashboard/plant/equipment">Back to the register</Link></Button>
        </CardContent>
      </Card>
    );
  }

  const hire = equipment.hire;
  const vendor = typeof hire?.vendor === "object" ? hire?.vendor : null;
  const unit = meterUnit(equipment.meterType);
  const disposed = equipment.status === "disposed";
  const machine: EquipmentRef = { _id: equipment._id, code: equipment.code, name: equipment.name, meterType: equipment.meterType, category: equipment.category };

  return (
    <div className="space-y-4">
      <Link href="/dashboard/plant/equipment" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Equipment register
      </Link>

      <Card>
        <CardHeader className="flex flex-col gap-3 pb-3 md:flex-row md:items-start md:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-lg">{equipment.code} · {equipment.name}</CardTitle>
              <EquipmentStatusBadge status={equipment.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              {CATEGORY_LABELS[equipment.category]} · {equipment.ownership === "hired" ? `Hired${vendor ? ` from ${vendor.name}` : ""}` : "Owned"}
            </p>
            {!!equipment.openBreakdowns && (
              <p className="flex items-center gap-1.5 text-sm text-red-600 dark:text-red-400">
                <AlertTriangle className="h-4 w-4" /> {equipment.openBreakdowns} open breakdown(s)
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {canLog && !disposed && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setReporting(true)}>
                <AlertTriangle className="h-4 w-4" /> Report breakdown
              </Button>
            )}
            {canManage && !disposed && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setDeploying(true)}>
                <Truck className="h-4 w-4" /> Deploy
              </Button>
            )}
            {canManage && (
              <>
                <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
                  <Pencil className="h-4 w-4" /> Edit
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="gap-1.5">Status <ChevronDown className="h-4 w-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {!["available", "deployed"].includes(equipment.status) && (
                      <DropdownMenuItem onClick={() => changeStatus("available")}>Return to service</DropdownMenuItem>
                    )}
                    {["available", "deployed"].includes(equipment.status) && (
                      <DropdownMenuItem onClick={() => changeStatus("under-maintenance")}>Mark under maintenance</DropdownMenuItem>
                    )}
                    {!disposed && (
                      <DropdownMenuItem className="text-destructive" onClick={() => setDisposing(true)}>Dispose of the machine</DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
            <Detail label="Make / model">{[equipment.make, equipment.machineModel].filter(Boolean).join(" ")}</Detail>
            <Detail label="Registration number">{equipment.registrationNumber}</Detail>
            <Detail label="Serial / chassis number">{equipment.serialNumber}</Detail>
            <Detail label="Year">{equipment.year}</Detail>
            <Detail label="Meter">{equipment.meterType === "km" ? "Odometer (km)" : "Hour meter"}</Detail>
            <Detail label="Last reading">
              {equipment.lastMeterReading !== null && equipment.lastMeterReading !== undefined
                ? `${formatNumber(equipment.lastMeterReading)} ${unit} on ${formatDay(equipment.lastLogDate)}`
                : ""}
            </Detail>
            <Detail label="Current deployment">
              {equipment.currentDeployment?.project
                ? `${equipment.currentDeployment.project.name}${equipment.currentDeployment.site ? ` · ${equipment.currentDeployment.site}` : ""}`
                : ""}
            </Detail>
            <Detail label="Active maintenance plans">{String(equipment.activePlans ?? 0)}</Detail>
            {equipment.ownership === "owned" ? (
              <>
                <Detail label="Purchase value">{equipment.purchaseValue !== undefined && equipment.purchaseValue !== null ? formatINR(equipment.purchaseValue) : ""}</Detail>
                <Detail label="Purchase date">{equipment.purchaseDate ? formatDay(equipment.purchaseDate) : ""}</Detail>
              </>
            ) : (
              <>
                <Detail label="Hire rate">{hire?.rateBasis ? `${formatINR(hire.rate)} ${RATE_LABELS[hire.rateBasis]}` : ""}</Detail>
                <Detail label="Minimum billing">
                  {hire?.rateBasis && hire.rateBasis !== "month" && hire.minimumBilling
                    ? `${formatNumber(hire.minimumBilling)} ${UNIT_LABELS[hire.rateBasis]} per month`
                    : "None"}
                </Detail>
                <Detail label="GST">{hire?.gstRate !== undefined ? `${hire.gstRate}%` : ""}</Detail>
                <Detail label="Vendor state / GSTIN">{[hire?.vendorState, hire?.vendorGstin].filter(Boolean).join(" · ")}</Detail>
              </>
            )}
          </dl>
          {equipment.notes && <p className="mt-3 whitespace-pre-line text-sm text-muted-foreground">{equipment.notes}</p>}
        </CardContent>
      </Card>

      <Tabs defaultValue="deployments" className="space-y-4">
        <TabsList className="flex-wrap">
          <TabsTrigger value="deployments">Deployments</TabsTrigger>
          <TabsTrigger value="logs">Daily logs</TabsTrigger>
          <TabsTrigger value="maintenance">Maintenance</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>
        <TabsContent value="deployments">
          <DeploymentsTab equipment={equipment} version={version} onChanged={refresh} />
        </TabsContent>
        <TabsContent value="logs">
          <LogsTab equipment={equipment} version={version} onChanged={refresh} />
        </TabsContent>
        <TabsContent value="maintenance" className="space-y-4">
          <DueServicesSection equipment={machine} version={version} onChanged={refresh} days={30} />
          <PlansSection equipment={machine} version={version} onChanged={refresh} />
          <ServicesSection equipment={machine} version={version} onChanged={refresh} />
          <BreakdownsSection equipment={machine} version={version} onChanged={refresh} />
        </TabsContent>
        <TabsContent value="documents">
          <Card>
            <CardContent className="pt-6">
              <DocumentsPanel
                equipmentId={equipment._id}
                documents={equipment.documents || []}
                canManage={canManage}
                onChanged={documents => setEquipment({ ...equipment, documents })}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <EquipmentFormDialog open={editing} equipment={equipment} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />
      <DeployDialog
        open={deploying}
        equipmentId={equipment._id}
        equipmentLabel={equipment.code}
        onClose={() => setDeploying(false)}
        onSaved={() => { setDeploying(false); refresh(); }}
      />
      <BreakdownDialog open={reporting} fixedEquipment={machine} onClose={() => setReporting(false)} onSaved={() => { setReporting(false); refresh(); }} />
      <AlertDialog open={disposing} onOpenChange={setDisposing}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Dispose of {equipment.code}?</AlertDialogTitle>
            <AlertDialogDescription>
              A disposed machine cannot be deployed, logged or billed. Release its current or planned deployment first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => changeStatus("disposed")}>Dispose</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
