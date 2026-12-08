"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { plantAPI, type ExpiringDocument, type PlantCostRow, type UtilisationRow } from "@/lib/api/plantAPI";
import { MachineCell } from "@/components/plant/MaintenanceSections";
import { DueBadge, EquipmentStatusBadge } from "@/components/plant/StatusBadge";
import { DOCUMENT_LABELS, formatDay, formatINR, formatMonth, formatNumber, monthStartLocal, todayLocal } from "@/components/plant/format";
import { useLoad, useLookup } from "@/components/plant/useLookup";

function Loading() {
  return <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-10" />)}</div>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-10 text-center text-sm text-muted-foreground">{children}</p>;
}

function DateField({ id, label, type, value, min, onChange }: {
  id: string; label: string; type: "date" | "month"; value: string; min?: string; onChange: (value: string) => void;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-xs text-muted-foreground">{label}</Label>
      <Input id={id} type={type} className="w-40" value={value} min={min} onChange={e => e.target.value && onChange(e.target.value)} />
    </div>
  );
}

function ProjectFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const projects = useLookup(() => plantAPI.projects(), true);
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">All projects</SelectItem>
        {(projects || []).map(p => <SelectItem key={p._id} value={p._id}>{p.name}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

const percent = (value: number) => `${formatNumber(value, 1)}%`;

// ---- Utilisation ----

function UtilisationReport() {
  const [from, setFrom] = useState(monthStartLocal());
  const [to, setTo] = useState(todayLocal());
  const [project, setProject] = useState("all");
  const params = { from, to, project: project === "all" ? undefined : project };
  const { data } = useLoad(() => plantAPI.utilisation(params), JSON.stringify(params), "Could not build the utilisation report", { from, to, rows: [] as UtilisationRow[] });
  const rows: UtilisationRow[] = data?.rows || [];

  const sum = (key: keyof Pick<UtilisationRow, "days" | "workingHours" | "idleHours" | "breakdownHours" | "availableHours" | "fuelLitres" | "fuelCost">) =>
    rows.reduce((total, row) => total + row[key], 0);
  const working = sum("workingHours");
  const available = sum("availableHours");
  const breakdown = sum("breakdownHours");

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <CardTitle className="text-base">Utilisation</CardTitle>
          <CardDescription>
            From approved logs. Utilisation is working hours over available hours (working plus idle); availability is available hours over available plus breakdown hours.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <DateField id="util-from" label="From" type="date" value={from} onChange={setFrom} />
          <DateField id="util-to" label="To" type="date" value={to} min={from} onChange={setTo} />
          <ProjectFilter value={project} onChange={setProject} />
        </div>
      </CardHeader>
      <CardContent>
        {!data ? <Loading /> : rows.length === 0 ? (
          <Empty>No approved logs between {formatDay(from)} and {formatDay(to)}.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Machine</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead className="text-right">Days</TableHead>
                  <TableHead className="text-right">Working h</TableHead>
                  <TableHead className="text-right">Idle h</TableHead>
                  <TableHead className="text-right">Breakdown h</TableHead>
                  <TableHead className="text-right">Available h</TableHead>
                  <TableHead className="text-right">Utilisation</TableHead>
                  <TableHead className="text-right">Availability</TableHead>
                  <TableHead className="text-right">Fuel</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={`${row.equipment._id}:${row.project._id}`}>
                    <MachineCell equipment={row.equipment} />
                    <TableCell className="max-w-[200px] truncate">{row.project.name || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.days}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(row.workingHours)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(row.idleHours)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(row.breakdownHours)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(row.availableHours)}</TableCell>
                    <TableCell className="text-right tabular-nums">{percent(row.utilisation)}</TableCell>
                    <TableCell className="text-right tabular-nums">{percent(row.availability)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right tabular-nums">
                      {formatNumber(row.fuelLitres)} L
                      <span className="block text-xs text-muted-foreground">{formatINR(row.fuelCost)}</span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2} className="font-semibold">Total</TableCell>
                  <TableCell className="text-right tabular-nums">{sum("days")}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(working)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(sum("idleHours"))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(breakdown)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(available)}</TableCell>
                  <TableCell className="text-right tabular-nums">{percent(available > 0 ? (working / available) * 100 : 0)}</TableCell>
                  <TableCell className="text-right tabular-nums">{percent(available + breakdown > 0 ? (available / (available + breakdown)) * 100 : 0)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {formatNumber(sum("fuelLitres"))} L
                    <span className="block text-xs text-muted-foreground">{formatINR(sum("fuelCost"))}</span>
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---- Plant cost ----

function PlantCostReport() {
  const currentMonth = todayLocal().slice(0, 7);
  const [fromMonth, setFromMonth] = useState(currentMonth);
  const [toMonth, setToMonth] = useState(currentMonth);
  const [project, setProject] = useState("all");
  const params = { fromMonth, toMonth, project: project === "all" ? undefined : project };
  const { data } = useLoad(() => plantAPI.plantCost(params), JSON.stringify(params), "Could not build the plant cost report", { fromMonth, toMonth, rows: [] as PlantCostRow[] });
  const rows: PlantCostRow[] = data?.rows || [];
  const sum = (key: "hire" | "fuel" | "fuelLitres" | "total") => rows.reduce((total, row) => total + row[key], 0);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <CardTitle className="text-base">Plant cost per project</CardTitle>
          <CardDescription>
            Hire from posted hire bills (taxable value, in the month of the bill date) and fuel from approved logs (in the month of the log).
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <DateField id="cost-from" label="From month" type="month" value={fromMonth} onChange={setFromMonth} />
          <DateField id="cost-to" label="To month" type="month" value={toMonth} min={fromMonth} onChange={setToMonth} />
          <ProjectFilter value={project} onChange={setProject} />
        </div>
      </CardHeader>
      <CardContent>
        {!data ? <Loading /> : rows.length === 0 ? (
          <Empty>No posted hire or approved fuel in this period.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead className="text-right">Hire</TableHead>
                  <TableHead className="text-right">Fuel (litres)</TableHead>
                  <TableHead className="text-right">Fuel</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={`${row.month}:${row.project._id}`}>
                    <TableCell className="whitespace-nowrap">{formatMonth(row.month)}</TableCell>
                    <TableCell className="max-w-[240px] truncate">{row.project.name || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(row.hire)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(row.fuelLitres)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(row.fuel)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatINR(row.total)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={2} className="font-semibold">Total</TableCell>
                  <TableCell className="text-right tabular-nums">{formatINR(sum("hire"))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatNumber(sum("fuelLitres"))}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatINR(sum("fuel"))}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{formatINR(sum("total"))}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ---- Expiring documents ----

function ExpiringDocumentsReport() {
  const [days, setDays] = useState("30");
  const { data } = useLoad(() => plantAPI.expiringDocuments(Number(days)), days, "Could not build the expiring documents report", [] as ExpiringDocument[]);

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <CardTitle className="text-base">Expiring documents</CardTitle>
          <CardDescription>Insurance, fitness, PUC and permits that have expired or expire within the window, on machines not disposed of.</CardDescription>
        </div>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            {["30", "60", "90", "180"].map(d => <SelectItem key={d} value={d}>Within {d} days</SelectItem>)}
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {!data ? <Loading /> : data.length === 0 ? (
          <Empty>No document has expired or expires within {days} days.</Empty>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Machine</TableHead>
                  <TableHead>Machine status</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Number</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead>Days left</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map(row => (
                  <TableRow key={`${row.equipment._id}:${row.type}`}>
                    <MachineCell equipment={row.equipment} />
                    <TableCell><EquipmentStatusBadge status={row.equipment.status} /></TableCell>
                    <TableCell>
                      <Link href={`/dashboard/plant/equipment/${row.equipment._id}`} className="hover:underline">{DOCUMENT_LABELS[row.type]}</Link>
                    </TableCell>
                    <TableCell>{row.number || "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDay(row.expiresOn)}</TableCell>
                    <TableCell><DueBadge daysLeft={row.daysLeft} warnWithin={Number(days)} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export default function PlantReportsPage() {
  return (
    <Tabs defaultValue="utilisation" className="space-y-4">
      <TabsList className="flex-wrap">
        <TabsTrigger value="utilisation">Utilisation</TabsTrigger>
        <TabsTrigger value="cost">Plant cost</TabsTrigger>
        <TabsTrigger value="documents">Expiring documents</TabsTrigger>
      </TabsList>
      <TabsContent value="utilisation"><UtilisationReport /></TabsContent>
      <TabsContent value="cost"><PlantCostReport /></TabsContent>
      <TabsContent value="documents"><ExpiringDocumentsReport /></TabsContent>
    </Tabs>
  );
}
