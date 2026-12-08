"use client";

import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plantAPI, plantError, type EquipmentLog, type EquipmentRef, type LogInput } from "@/lib/api/plantAPI";
import { formatDay, formatNumber, operatorLabel, toNumberField, todayLocal } from "./format";
import { useLookup } from "./useLookup";

const emptyLog = (): LogInput => ({
  project: "",
  date: todayLocal(),
  meterStart: "",
  meterEnd: "",
  workingHours: "",
  idleHours: "",
  breakdownHours: "",
  fuelLitres: "",
  fuelCost: "",
  operatorEmployee: "",
  operatorName: "",
  remarks: "",
});

const fromLog = (log: EquipmentLog): LogInput => ({
  project: log.project?._id || "",
  date: log.date,
  meterStart: log.meterStart,
  meterEnd: log.meterEnd,
  workingHours: log.workingHours,
  idleHours: log.idleHours,
  breakdownHours: log.breakdownHours,
  fuelLitres: log.fuelLitres,
  fuelCost: log.fuelCost,
  operatorEmployee: log.operator?.employee?._id || "",
  operatorName: log.operator?.name || "",
  remarks: log.remarks || "",
});

/**
 * Enters or corrects a day's logbook entry. The project comes from the machine's deployment on
 * that date; the server re-checks it, along with one log per machine per day.
 */
export function LogFormDialog({
  open, log, fixedEquipment, onClose, onSaved,
}: { open: boolean; log?: EquipmentLog | null; fixedEquipment?: EquipmentRef | null; onClose: () => void; onSaved: () => void }) {
  const [equipmentId, setEquipmentId] = useState("");
  const [form, setForm] = useState<LogInput>(emptyLog());
  const [operatorMode, setOperatorMode] = useState<"employee" | "hired">("employee");
  const [saving, setSaving] = useState(false);

  const machines = useLookup(() => plantAPI.equipmentOptions(), open && !log && !fixedEquipment);
  const operators = useLookup(() => plantAPI.operators(), open);
  const deployments = useLookup(
    () => (equipmentId ? plantAPI.listDeployments({ equipment: equipmentId, limit: 100 }).then(p => p.items) : Promise.resolve([])),
    open && !!equipmentId,
    equipmentId
  );

  useEffect(() => {
    if (!open) return;
    setEquipmentId(log?.equipment?._id || fixedEquipment?._id || "");
    setForm(log ? fromLog(log) : emptyLog());
    setOperatorMode(log && !log.operator?.employee && log.operator?.name ? "hired" : "employee");
  }, [open, log, fixedEquipment]);

  const set = <K extends keyof LogInput>(key: K, value: LogInput[K]) => setForm(prev => ({ ...prev, [key]: value }));

  const machine = useMemo(() => {
    if (log) return log.equipment;
    if (fixedEquipment) return fixedEquipment;
    return (machines || []).find(m => m._id === equipmentId) || null;
  }, [log, fixedEquipment, machines, equipmentId]);
  const isOdometer = (log?.meterUnit || machine?.meterType) === "km";

  // Deployments of this machine covering the chosen date (normally exactly one)
  const covering = useMemo(
    () => (deployments || []).filter(d => d.fromDate <= form.date && (!d.toDate || d.toDate >= form.date)),
    [deployments, form.date]
  );

  useEffect(() => {
    if (covering.length === 1 && form.project !== covering[0].project?._id) set("project", covering[0].project?._id || "");
    if (covering.length === 0 && form.project && deployments) set("project", "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [covering]);

  const run = form.meterStart !== "" && form.meterEnd !== "" ? Number(form.meterEnd) - Number(form.meterStart) : null;

  const save = async () => {
    setSaving(true);
    const body: LogInput = {
      ...form,
      operatorEmployee: operatorMode === "employee" ? form.operatorEmployee : "",
      operatorName: operatorMode === "hired" ? form.operatorName : "",
      ...(isOdometer ? {} : { workingHours: undefined }),
    };
    try {
      if (log) await plantAPI.updateLog(log._id, body);
      else await plantAPI.createLog({ ...body, equipment: equipmentId });
      toast.success(log ? "Log updated and resubmitted" : "Log submitted for approval");
      onSaved();
    } catch (error) {
      toast.error(plantError(error, "Could not save the log"));
    } finally {
      setSaving(false);
    }
  };

  const numberInput = (key: keyof LogInput, label: string, id: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" min={0} step="0.1" value={form[key] as number | ""}
        onChange={e => set(key, toNumberField(e.target.value) as never)} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{log ? `Edit log · ${log.equipment?.code} · ${formatDay(log.date)}` : "Daily log"}</DialogTitle>
          <DialogDescription>One entry per machine per day. It goes to an approver once saved.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Machine</Label>
            {log || fixedEquipment ? (
              <Input value={log ? `${log.equipment?.code} · ${log.equipment?.name}` : machine ? `${machine.code} · ${machine.name}` : ""} disabled />
            ) : (
              <Select value={equipmentId} onValueChange={setEquipmentId}>
                <SelectTrigger><SelectValue placeholder={machines === null ? "Loading…" : machines.length ? "Choose a machine" : "No machines registered"} /></SelectTrigger>
                <SelectContent>
                  {(machines || []).map(m => <SelectItem key={m._id} value={m._id}>{m.code} · {m.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="log-date">Date</Label>
            <Input id="log-date" type="date" max={todayLocal()} value={form.date} onChange={e => set("date", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project</Label>
            <Select value={form.project} onValueChange={v => set("project", v)} disabled={covering.length === 0}>
              <SelectTrigger>
                <SelectValue placeholder={!equipmentId ? "Choose a machine first" : deployments === null ? "Loading…" : "No deployment covers this date"} />
              </SelectTrigger>
              <SelectContent>
                {covering.map(d => <SelectItem key={d._id} value={d.project?._id || d._id}>{d.project?.name}{d.site ? ` · ${d.site}` : ""}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          {numberInput("meterStart", isOdometer ? "Odometer start (km)" : "Hour meter start", "log-ms")}
          {numberInput("meterEnd", isOdometer ? "Odometer end (km)" : "Hour meter end", "log-me")}
          {isOdometer ? (
            <>
              <div className="space-y-1.5">
                <Label>Distance</Label>
                <Input value={run !== null ? `${formatNumber(run)} km` : ""} disabled />
              </div>
              {numberInput("workingHours", "Working hours", "log-wh")}
            </>
          ) : (
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Working hours (from the meter)</Label>
              <Input value={run !== null ? `${formatNumber(run)} h` : ""} disabled />
            </div>
          )}
          {numberInput("idleHours", "Idle hours", "log-ih")}
          {numberInput("breakdownHours", "Breakdown hours", "log-bh")}
          {numberInput("fuelLitres", "Fuel issued (litres)", "log-fl")}
          {numberInput("fuelCost", "Fuel cost (₹)", "log-fc")}

          <div className="space-y-1.5">
            <Label>Operator</Label>
            <Select value={operatorMode} onValueChange={v => setOperatorMode(v as "employee" | "hired")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="employee">Our employee</SelectItem>
                <SelectItem value="hired">Hired / vendor operator</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{operatorMode === "employee" ? "Employee" : "Operator name"}</Label>
            {operatorMode === "employee" ? (
              <Select value={form.operatorEmployee || ""} onValueChange={v => set("operatorEmployee", v)}>
                <SelectTrigger><SelectValue placeholder={operators === null ? "Loading…" : operators.length ? "Choose" : "No active employees"} /></SelectTrigger>
                <SelectContent>
                  {(operators || []).map(o => <SelectItem key={o._id} value={o._id}>{operatorLabel(o)}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : (
              <Input value={form.operatorName || ""} onChange={e => set("operatorName", e.target.value)} />
            )}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="log-remarks">Remarks</Label>
            <Textarea id="log-remarks" rows={2} value={form.remarks || ""} onChange={e => set("remarks", e.target.value)} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || !equipmentId || !form.project} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {log ? "Save and resubmit" : "Submit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
