"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { errorMessage, formatDateTime, payrollAPI, type PayrollSettings } from "@/lib/api/hr/payrollAPI";
import { RequirePayrollView, usePayrollAccess } from "@/components/hr/payroll/PayrollAccess";

// PT slabs are edited as text so blank "to" and "February" cells stay blank.
interface SlabRow { state: string; fromAmount: string; toAmount: string; monthlyTax: string; februaryTax: string }

type NumberSection = "pf" | "esi" | "settlement";

function NumberField({ label, hint, value, disabled, onChange, suffix }: {
  label: string; hint?: string; value: number; disabled: boolean; onChange: (v: number) => void; suffix?: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <Input type="number" min={0} step="any" value={Number.isFinite(value) ? value : ""} disabled={disabled}
          onChange={e => onChange(e.target.value === "" ? NaN : Number(e.target.value))} />
        {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function SettingsForm() {
  const { canManage } = usePayrollAccess();
  const [settings, setSettings] = useState<PayrollSettings | null>(null);
  const [slabs, setSlabs] = useState<SlabRow[]>([]);
  const [saving, setSaving] = useState(false);

  const hydrate = (s: PayrollSettings) => {
    setSettings(s);
    setSlabs(s.ptSlabs.map(p => ({
      state: p.state,
      fromAmount: String(p.fromAmount),
      toAmount: p.toAmount === null || p.toAmount === undefined ? "" : String(p.toAmount),
      monthlyTax: String(p.monthlyTax),
      februaryTax: p.februaryTax === null || p.februaryTax === undefined ? "" : String(p.februaryTax),
    })));
  };

  useEffect(() => {
    payrollAPI.getSettings().then(hydrate).catch(error => toast.error(errorMessage(error, "Could not load payroll settings")));
  }, []);

  if (!settings) return <Skeleton className="h-96 w-full" />;

  const readOnly = !canManage;
  const setNumber = (section: NumberSection, field: string, value: number) =>
    setSettings({ ...settings, [section]: { ...settings[section], [field]: value } });
  const setSlab = (i: number, field: keyof SlabRow, value: string) =>
    setSlabs(slabs.map((s, idx) => (idx === i ? { ...s, [field]: value } : s)));
  const toggleUnpaid = (type: string, on: boolean) =>
    setSettings({ ...settings, unpaidLeaveTypes: on ? [...settings.unpaidLeaveTypes, type] : settings.unpaidLeaveTypes.filter(t => t !== type) });

  const save = async () => {
    const blank = [settings.pf, settings.esi, settings.settlement]
      .flatMap(section => Object.values(section))
      .some(v => typeof v === "number" && !Number.isFinite(v));
    if (blank) {
      toast.error("Fill in every rate and limit before saving");
      return;
    }
    setSaving(true);
    try {
      const updated = await payrollAPI.updateSettings({
        pf: settings.pf,
        esi: settings.esi,
        settlement: settings.settlement,
        unpaidLeaveTypes: settings.unpaidLeaveTypes,
        unmarkedDays: settings.unmarkedDays,
        ptSlabs: slabs.map(s => ({
          state: s.state.trim(),
          fromAmount: Number(s.fromAmount),
          toAmount: s.toAmount.trim() === "" ? null : Number(s.toAmount),
          monthlyTax: Number(s.monthlyTax),
          februaryTax: s.februaryTax.trim() === "" ? null : Number(s.februaryTax),
        })),
      });
      hydrate(updated);
      toast.success("Payroll settings saved. They apply to runs computed from now on.");
    } catch (error) {
      toast.error(errorMessage(error, "Could not save payroll settings"));
    } finally {
      setSaving(false);
    }
  };

  const pf = settings.pf;
  const esi = settings.esi;
  const fnf = settings.settlement;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Changes apply to pay runs computed after saving; posted runs keep their figures.
          {settings.updatedAt ? ` Last saved ${formatDateTime(settings.updatedAt)}.` : ""}
        </p>
        {canManage && (
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save settings
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Provident Fund</CardTitle>
          <CardDescription>On earned basic + DA. The employer share is split into EPS (capped at the wage ceiling) and EPF.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <NumberField label="Employee rate" suffix="%" value={pf.employeeRate} disabled={readOnly} onChange={v => setNumber("pf", "employeeRate", v)} />
          <NumberField label="Employer rate" suffix="%" value={pf.employerRate} disabled={readOnly} onChange={v => setNumber("pf", "employerRate", v)} />
          <NumberField label="EPS rate" suffix="%" hint="Part of the employer rate" value={pf.epsRate} disabled={readOnly} onChange={v => setNumber("pf", "epsRate", v)} />
          <NumberField label="Wage ceiling" suffix="₹" value={pf.wageCeiling} disabled={readOnly} onChange={v => setNumber("pf", "wageCeiling", v)} />
          <NumberField label="EDLI rate" suffix="%" hint="Employer, on wages up to the ceiling" value={pf.edliRate} disabled={readOnly} onChange={v => setNumber("pf", "edliRate", v)} />
          <NumberField label="Admin charges" suffix="%" hint="Employer, on EPF wages" value={pf.adminChargesRate} disabled={readOnly} onChange={v => setNumber("pf", "adminChargesRate", v)} />
          <NumberField label="EPS age limit" suffix="years" hint="From this age the whole employer share goes to EPF" value={pf.epsAgeLimit} disabled={readOnly} onChange={v => setNumber("pf", "epsAgeLimit", v)} />
          <div className="flex items-start gap-3 pt-6">
            <Switch id="pf-actual" checked={pf.computeOnActualBasic} disabled={readOnly}
              onCheckedChange={v => setSettings({ ...settings, pf: { ...pf, computeOnActualBasic: v } })} />
            <Label htmlFor="pf-actual" className="text-sm font-normal leading-snug">
              Compute EPF on actual basic + DA (above the ceiling). EPS and EDLI stay capped.
            </Label>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">ESI</CardTitle>
          <CardDescription>For employees whose contracted monthly gross is at or below the ceiling and whose structure has ESI on.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <NumberField label="Employee rate" suffix="%" value={esi.employeeRate} disabled={readOnly} onChange={v => setNumber("esi", "employeeRate", v)} />
          <NumberField label="Employer rate" suffix="%" value={esi.employerRate} disabled={readOnly} onChange={v => setNumber("esi", "employerRate", v)} />
          <NumberField label="Wage ceiling" suffix="₹" value={esi.wageCeiling} disabled={readOnly} onChange={v => setNumber("esi", "wageCeiling", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                Professional Tax slabs
                {slabs.length === 0 && (
                  <span className="flex items-center gap-1 text-xs font-normal text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" /> PT not configured
                  </span>
                )}
              </CardTitle>
              <CardDescription>
                Enter each state&apos;s slabs on monthly gross. With no slabs for a state, PT is 0. February tax, when set, replaces the monthly tax in February.
              </CardDescription>
            </div>
            {canManage && (
              <Button variant="outline" size="sm" className="gap-1.5"
                onClick={() => setSlabs([...slabs, { state: slabs[slabs.length - 1]?.state || "", fromAmount: "", toAmount: "", monthlyTax: "", februaryTax: "" }])}>
                <Plus className="h-4 w-4" /> Add slab
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {slabs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No slabs entered.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>State</TableHead>
                    <TableHead>Gross from (₹)</TableHead>
                    <TableHead>Gross to (₹)</TableHead>
                    <TableHead>Monthly tax (₹)</TableHead>
                    <TableHead>February tax (₹)</TableHead>
                    {canManage && <TableHead className="w-12" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {slabs.map((s, i) => (
                    <TableRow key={i}>
                      <TableCell><Input className="h-8 w-40" value={s.state} disabled={readOnly} onChange={e => setSlab(i, "state", e.target.value)} aria-label="State" /></TableCell>
                      <TableCell><Input className="h-8 w-28" type="number" min={0} value={s.fromAmount} disabled={readOnly} onChange={e => setSlab(i, "fromAmount", e.target.value)} aria-label="Gross from" /></TableCell>
                      <TableCell><Input className="h-8 w-28" type="number" min={0} placeholder="No limit" value={s.toAmount} disabled={readOnly} onChange={e => setSlab(i, "toAmount", e.target.value)} aria-label="Gross to" /></TableCell>
                      <TableCell><Input className="h-8 w-24" type="number" min={0} value={s.monthlyTax} disabled={readOnly} onChange={e => setSlab(i, "monthlyTax", e.target.value)} aria-label="Monthly tax" /></TableCell>
                      <TableCell><Input className="h-8 w-24" type="number" min={0} placeholder="Same" value={s.februaryTax} disabled={readOnly} onChange={e => setSlab(i, "februaryTax", e.target.value)} aria-label="February tax" /></TableCell>
                      {canManage && (
                        <TableCell>
                          <Button variant="ghost" size="icon" aria-label="Remove slab" onClick={() => setSlabs(slabs.filter((_, idx) => idx !== i))}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            The state comes from the salary structure, else the employee&apos;s work location, else their address.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Attendance and leave</CardTitle>
          <CardDescription>
            Days count from approved attendance (present and late a full day, half-day half) and approved leave. Leave types and quotas come from the organisation leave policy.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <Label>Unpaid leave types (loss of pay)</Label>
            <div className="grid grid-cols-2 gap-2">
              {settings.leaveTypes.map(type => (
                <label key={type} className="flex items-center gap-2 text-sm capitalize">
                  <Checkbox checked={settings.unpaidLeaveTypes.includes(type)} disabled={readOnly}
                    onCheckedChange={v => toggleUnpaid(type, v === true)} />
                  {type}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">Every other approved leave is paid.</p>
          </div>
          <div className="space-y-2">
            <Label>Working day with no attendance and no leave</Label>
            <Select value={settings.unmarkedDays} disabled={readOnly}
              onValueChange={v => setSettings({ ...settings, unmarkedDays: v as PayrollSettings["unmarkedDays"] })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="lop">Loss of pay</SelectItem>
                <SelectItem value="present">Treat as present</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Full and final settlement</CardTitle>
          <CardDescription>Leave encashment = days × basic / divisor. Gratuity = days / divisor × last basic + DA × completed years, once the minimum service is met.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField label="Encashment divisor" value={fnf.encashmentDivisor} disabled={readOnly} onChange={v => setNumber("settlement", "encashmentDivisor", v)} />
          <NumberField label="Gratuity days per year" value={fnf.gratuityDays} disabled={readOnly} onChange={v => setNumber("settlement", "gratuityDays", v)} />
          <NumberField label="Gratuity divisor" value={fnf.gratuityDivisor} disabled={readOnly} onChange={v => setNumber("settlement", "gratuityDivisor", v)} />
          <NumberField label="Gratuity minimum service" suffix="years" value={fnf.gratuityMinYears} disabled={readOnly} onChange={v => setNumber("settlement", "gratuityMinYears", v)} />
          <NumberField label="Gratuity ceiling" suffix="₹" value={fnf.gratuityCap} disabled={readOnly} onChange={v => setNumber("settlement", "gratuityCap", v)} />
          <NumberField label="Notice pay divisor" hint="Daily rate = monthly gross / divisor" value={fnf.noticePayDivisor} disabled={readOnly} onChange={v => setNumber("settlement", "noticePayDivisor", v)} />
        </CardContent>
      </Card>
    </div>
  );
}

export default function PayrollSettingsPage() {
  return (
    <RequirePayrollView>
      <SettingsForm />
    </RequirePayrollView>
  );
}
