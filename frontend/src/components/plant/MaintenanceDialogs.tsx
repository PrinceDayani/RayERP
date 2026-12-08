"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  SERVICE_TYPES, plantAPI, plantError,
  type Breakdown, type EquipmentRef, type MaintenancePlan, type PlanInput, type ServiceInput, type ServiceType
} from "@/lib/api/plantAPI";
import { SERVICE_LABELS, formatDay, meterUnit, toNumberField, todayLocal } from "./format";
import { useLookup } from "./useLookup";

const NONE = "none";

function Field({ label, htmlFor, wide, hint, children }: { label: string; htmlFor?: string; wide?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div className={`space-y-1.5 ${wide ? "sm:col-span-2" : ""}`}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SaveFooter({ saving, disabled, onClose, onSave, label = "Save" }: { saving: boolean; disabled?: boolean; onClose: () => void; onSave: () => void; label?: string }) {
  return (
    <DialogFooter>
      <Button variant="outline" onClick={onClose}>Cancel</Button>
      <Button onClick={onSave} disabled={saving || disabled} className="gap-2">
        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
        {label}
      </Button>
    </DialogFooter>
  );
}

/** Machine picker, or the fixed machine shown read-only. */
function MachineField({ fixed, value, onChange, enabled }: { fixed?: EquipmentRef | null; value: string; onChange: (id: string, machine?: EquipmentRef) => void; enabled: boolean }) {
  const machines = useLookup(() => plantAPI.equipmentOptions(), enabled && !fixed);
  if (fixed) return <Input value={`${fixed.code} · ${fixed.name}`} disabled />;
  return (
    <Select value={value} onValueChange={id => onChange(id, (machines || []).find(m => m._id === id))}>
      <SelectTrigger><SelectValue placeholder={machines === null ? "Loading…" : machines.length ? "Choose a machine" : "No machines registered"} /></SelectTrigger>
      <SelectContent>
        {(machines || []).map(m => <SelectItem key={m._id} value={m._id}>{m.code} · {m.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

export function PlanDialog({
  open, plan, fixedEquipment, onClose, onSaved,
}: { open: boolean; plan?: MaintenancePlan | null; fixedEquipment?: EquipmentRef | null; onClose: () => void; onSaved: () => void }) {
  const [machine, setMachine] = useState<EquipmentRef | null>(null);
  const [form, setForm] = useState<PlanInput>({ title: "", basis: "days", interval: "", lastDoneOn: todayLocal(), lastDoneMeter: "", active: true, notes: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMachine(plan?.equipment || fixedEquipment || null);
    setForm(plan
      ? { title: plan.title, basis: plan.basis, interval: plan.interval, lastDoneOn: plan.lastDoneOn || "", lastDoneMeter: plan.lastDoneMeter ?? "", active: plan.active, notes: plan.notes || "" }
      : { title: "", basis: "days", interval: "", lastDoneOn: todayLocal(), lastDoneMeter: "", active: true, notes: "" });
  }, [open, plan, fixedEquipment]);

  const set = <K extends keyof PlanInput>(key: K, value: PlanInput[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const unit = meterUnit(machine?.meterType) === "km" ? "km" : "hours";

  const save = async () => {
    setSaving(true);
    try {
      if (plan) await plantAPI.updatePlan(plan._id, form);
      else await plantAPI.createPlan({ ...form, equipment: machine?._id });
      toast.success(plan ? "Plan updated" : "Plan created");
      onSaved();
    } catch (error) {
      toast.error(plantError(error, "Could not save the plan"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{plan ? "Edit maintenance plan" : "New maintenance plan"}</DialogTitle>
          <DialogDescription>Service every so many meter {unit} or days. Reminders go out 7 days ahead and when overdue.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Machine" wide>
            <MachineField fixed={plan?.equipment || fixedEquipment} value={machine?._id || ""} enabled={open} onChange={(_, m) => setMachine(m || null)} />
          </Field>
          <Field label="Service" htmlFor="plan-title" wide>
            <Input id="plan-title" value={form.title} onChange={e => set("title", e.target.value)} />
          </Field>
          <Field label="Every">
            <Select value={form.basis} onValueChange={v => set("basis", v as "meter" | "days")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="days">Days</SelectItem>
                <SelectItem value="meter">Meter {unit}</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label="Interval" htmlFor="plan-interval">
            <Input id="plan-interval" type="number" min={1} value={form.interval} onChange={e => set("interval", toNumberField(e.target.value))} />
          </Field>
          <Field label="Last done on" htmlFor="plan-last">
            <Input id="plan-last" type="date" max={todayLocal()} value={form.lastDoneOn || ""} onChange={e => set("lastDoneOn", e.target.value)} />
          </Field>
          {form.basis === "meter" && (
            <Field label={`Meter at last service (${unit})`} htmlFor="plan-meter">
              <Input id="plan-meter" type="number" min={0} value={form.lastDoneMeter ?? ""} onChange={e => set("lastDoneMeter", toNumberField(e.target.value))} />
            </Field>
          )}
          <Field label="Notes" htmlFor="plan-notes" wide>
            <Textarea id="plan-notes" rows={2} value={form.notes || ""} onChange={e => set("notes", e.target.value)} />
          </Field>
          {plan && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <Switch checked={!!form.active} onCheckedChange={v => set("active", v)} /> Active
            </label>
          )}
        </div>
        <SaveFooter saving={saving} disabled={!machine || !form.title || !form.interval} onClose={onClose} onSave={save} />
      </DialogContent>
    </Dialog>
  );
}

export function ServiceDialog({
  open, fixedEquipment, onClose, onSaved,
}: { open: boolean; fixedEquipment?: EquipmentRef | null; onClose: () => void; onSaved: () => void }) {
  const blank = (): ServiceInput => ({ equipment: "", date: todayLocal(), type: "preventive", description: "", meterReading: "", cost: "", vendorName: "", nextDueOn: "", nextDueMeter: "" });
  const [machine, setMachine] = useState<EquipmentRef | null>(null);
  const [form, setForm] = useState<ServiceInput>(blank());
  const [plan, setPlan] = useState(NONE);
  const [vendor, setVendor] = useState(NONE);
  const [breakdown, setBreakdown] = useState(NONE);
  const [saving, setSaving] = useState(false);

  const machineId = machine?._id || "";
  const plans = useLookup(() => plantAPI.listPlans({ equipment: machineId, active: true, limit: 100 }).then(p => p.items), open && !!machineId, machineId);
  const breakdowns = useLookup(() => plantAPI.listBreakdowns({ equipment: machineId, status: "open", limit: 100 }).then(p => p.items), open && !!machineId, machineId);
  const vendors = useLookup(() => plantAPI.vendors(), open);

  useEffect(() => {
    if (!open) return;
    setMachine(fixedEquipment || null);
    setForm(blank());
    setPlan(NONE);
    setVendor(NONE);
    setBreakdown(NONE);
  }, [open, fixedEquipment]);

  const set = <K extends keyof ServiceInput>(key: K, value: ServiceInput[K]) => setForm(prev => ({ ...prev, [key]: value }));
  const unit = meterUnit(machine?.meterType);

  const save = async () => {
    setSaving(true);
    try {
      await plantAPI.createService({
        ...form,
        equipment: machineId,
        plan: plan === NONE ? undefined : plan,
        vendor: vendor === NONE ? undefined : vendor,
        breakdown: breakdown === NONE ? undefined : breakdown,
        ...(plan === NONE ? {} : { nextDueOn: undefined, nextDueMeter: undefined }),
      });
      toast.success("Service recorded");
      onSaved();
    } catch (error) {
      toast.error(plantError(error, "Could not record the service"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record a service</DialogTitle>
          <DialogDescription>Linking a plan moves its last service to this one and works out the next due from it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Machine" wide>
            <MachineField fixed={fixedEquipment} value={machineId} enabled={open} onChange={(_, m) => { setMachine(m || null); setPlan(NONE); setBreakdown(NONE); }} />
          </Field>
          <Field label="Date" htmlFor="svc-date">
            <Input id="svc-date" type="date" max={todayLocal()} value={form.date} onChange={e => set("date", e.target.value)} />
          </Field>
          <Field label="Type">
            <Select value={form.type} onValueChange={v => set("type", v as ServiceType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SERVICE_TYPES.map(t => <SelectItem key={t} value={t}>{SERVICE_LABELS[t]}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Plan">
            <Select value={plan} onValueChange={setPlan} disabled={!machineId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No plan</SelectItem>
                {(plans || []).map(p => <SelectItem key={p._id} value={p._id}>{p.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Breakdown">
            <Select value={breakdown} onValueChange={setBreakdown} disabled={!machineId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not for a breakdown</SelectItem>
                {(breakdowns || []).map(b => <SelectItem key={b._id} value={b._id}>{formatDay(b.reportedOn)} · {b.description.slice(0, 40)}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label={`Meter reading (${unit})`} htmlFor="svc-meter">
            <Input id="svc-meter" type="number" min={0} value={form.meterReading ?? ""} onChange={e => set("meterReading", toNumberField(e.target.value))} />
          </Field>
          <Field label="Cost (₹)" htmlFor="svc-cost">
            <Input id="svc-cost" type="number" min={0} value={form.cost ?? ""} onChange={e => set("cost", toNumberField(e.target.value))} />
          </Field>
          <Field label="Vendor">
            <Select value={vendor} onValueChange={setVendor}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>In-house / other</SelectItem>
                {(vendors || []).map(v => <SelectItem key={v._id} value={v._id}>{v.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          {vendor === NONE && (
            <Field label="Workshop / mechanic" htmlFor="svc-vname">
              <Input id="svc-vname" value={form.vendorName || ""} onChange={e => set("vendorName", e.target.value)} />
            </Field>
          )}
          {plan === NONE && (
            <>
              <Field label="Next due on" htmlFor="svc-next">
                <Input id="svc-next" type="date" value={form.nextDueOn || ""} onChange={e => set("nextDueOn", e.target.value)} />
              </Field>
              <Field label={`Next due at (${unit})`} htmlFor="svc-nextm">
                <Input id="svc-nextm" type="number" min={0} value={form.nextDueMeter ?? ""} onChange={e => set("nextDueMeter", toNumberField(e.target.value))} />
              </Field>
            </>
          )}
          <Field label="Work done" htmlFor="svc-desc" wide>
            <Textarea id="svc-desc" rows={2} value={form.description || ""} onChange={e => set("description", e.target.value)} />
          </Field>
        </div>
        <SaveFooter saving={saving} disabled={!machineId || !form.date} onClose={onClose} onSave={save} />
      </DialogContent>
    </Dialog>
  );
}

export function BreakdownDialog({
  open, fixedEquipment, onClose, onSaved,
}: { open: boolean; fixedEquipment?: EquipmentRef | null; onClose: () => void; onSaved: () => void }) {
  const [machineId, setMachineId] = useState("");
  const [project, setProject] = useState(NONE);
  const [reportedOn, setReportedOn] = useState(todayLocal());
  const [description, setDescription] = useState("");
  const [cause, setCause] = useState("");
  const [saving, setSaving] = useState(false);
  const projects = useLookup(() => plantAPI.projects(), open);

  useEffect(() => {
    if (!open) return;
    setMachineId(fixedEquipment?._id || "");
    setProject(NONE);
    setReportedOn(todayLocal());
    setDescription("");
    setCause("");
  }, [open, fixedEquipment]);

  const save = async () => {
    setSaving(true);
    try {
      await plantAPI.reportBreakdown({ equipment: machineId, project: project === NONE ? undefined : project, reportedOn, description, cause });
      toast.success("Breakdown reported; the machine is marked as broken down");
      onSaved();
    } catch (error) {
      toast.error(plantError(error, "Could not report the breakdown"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Report a breakdown</DialogTitle>
          <DialogDescription>The machine stays in breakdown status until a manager resolves it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Machine" wide>
            <MachineField fixed={fixedEquipment} value={machineId} enabled={open} onChange={id => setMachineId(id)} />
          </Field>
          <Field label="Project">
            <Select value={project} onValueChange={setProject}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Not on a project</SelectItem>
                {(projects || []).map(p => <SelectItem key={p._id} value={p._id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
          <Field label="Reported on" htmlFor="bd-date">
            <Input id="bd-date" type="date" max={todayLocal()} value={reportedOn} onChange={e => setReportedOn(e.target.value)} />
          </Field>
          <Field label="What happened" htmlFor="bd-desc" wide>
            <Textarea id="bd-desc" rows={3} value={description} onChange={e => setDescription(e.target.value)} />
          </Field>
          <Field label="Suspected cause" htmlFor="bd-cause" wide>
            <Input id="bd-cause" value={cause} onChange={e => setCause(e.target.value)} />
          </Field>
        </div>
        <SaveFooter saving={saving} disabled={!machineId || !description.trim()} onClose={onClose} onSave={save} label="Report" />
      </DialogContent>
    </Dialog>
  );
}

export function ResolveBreakdownDialog({
  breakdown, onClose, onSaved,
}: { breakdown: Breakdown | null; onClose: () => void; onSaved: () => void }) {
  const [resolvedOn, setResolvedOn] = useState(todayLocal());
  const [resolution, setResolution] = useState("");
  const [repairCost, setRepairCost] = useState<number | "">("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!breakdown) return;
    setResolvedOn(todayLocal());
    setResolution("");
    setRepairCost("");
  }, [breakdown]);

  const save = async () => {
    if (!breakdown) return;
    setSaving(true);
    try {
      await plantAPI.resolveBreakdown(breakdown._id, { resolvedOn, resolution, repairCost });
      toast.success("Breakdown resolved");
      onSaved();
    } catch (error) {
      toast.error(plantError(error, "Could not resolve the breakdown"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!breakdown} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Resolve breakdown · {breakdown?.equipment?.code}</DialogTitle>
          <DialogDescription>Resolving the last open breakdown returns the machine to service.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Resolved on" htmlFor="rb-date">
            <Input id="rb-date" type="date" min={breakdown?.reportedOn} max={todayLocal()} value={resolvedOn} onChange={e => setResolvedOn(e.target.value)} />
          </Field>
          <Field label="Repair cost (₹)" htmlFor="rb-cost">
            <Input id="rb-cost" type="number" min={0} value={repairCost} onChange={e => setRepairCost(toNumberField(e.target.value))} />
          </Field>
          <Field label="Repair carried out" htmlFor="rb-res" wide>
            <Textarea id="rb-res" rows={3} value={resolution} onChange={e => setResolution(e.target.value)} />
          </Field>
        </div>
        <SaveFooter saving={saving} onClose={onClose} onSave={save} label="Resolve" />
      </DialogContent>
    </Dialog>
  );
}
