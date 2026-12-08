"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { Pill } from "@/components/quality/common";
import { PermitStatusBadge } from "@/components/safety/SafetyBadges";
import { searchProjects } from "@/components/safety/pickers";
import { APP_TIMEZONE, errorMessage, formatDateTime, type PickerOption } from "@/lib/api/qualityAPI";
import {
  INCIDENT_CLASSIFICATION_LABELS, PERMIT_TYPE_LABELS, safetyAPI,
  type IncidentClassification, type SafetySummary
} from "@/lib/api/safetyAPI";

const monthLabel = (month: string) => {
  const [year, m] = month.split("-").map(Number);
  return new Date(Date.UTC(year, m - 1, 1)).toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
};

/** The current month and the eleven before it, as YYYY-MM in the business timezone. */
const defaultRange = () => {
  const [year, month] = new Date().toLocaleDateString("en-CA", { timeZone: APP_TIMEZONE }).split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 12, 1));
  const label = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  return { from: label(start), to: label(new Date(Date.UTC(year, month - 1, 1))) };
};

const number = (n: number) => n.toLocaleString("en-IN");
const rate = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-IN", { maximumFractionDigits: 2 }));

const CLASSIFICATION_ORDER: Array<IncidentClassification | "unclassified"> = [
  "near_miss", "first_aid", "medical_treatment", "lost_time", "fatal", "property_damage", "unclassified",
];

function Tile({ label, value, hint, alert }: { label: string; value: string; hint?: string; alert?: boolean }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className={`mt-1 text-2xl font-semibold tabular-nums ${alert ? "text-destructive" : ""}`}>{value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export default function SafetyOverviewPage() {
  const [from, setFrom] = useState(() => defaultRange().from);
  const [to, setTo] = useState(() => defaultRange().to);
  const [project, setProject] = useState<PickerOption | null>(null);
  const [summary, setSummary] = useState<SafetySummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    safetyAPI
      .summary({ from, to, project: project?.id })
      .then(data => { if (!cancelled) setSummary(data); })
      .catch(error => { if (!cancelled) toast.error(errorMessage(error, "Could not load the safety report")); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [from, to, project?.id]);

  const overall = summary?.overall;
  const classes = CLASSIFICATION_ORDER.filter(c => overall?.byClassification[c]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="space-y-1.5">
            <Label htmlFor="sr-from">From month</Label>
            <Input id="sr-from" type="month" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} className="w-[170px]" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sr-to">To month</Label>
            <Input id="sr-to" type="month" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} className="w-[170px]" />
          </div>
          <div className="min-w-[240px] flex-1 space-y-1.5">
            <Label>Project</Label>
            <SearchPicker value={project} onChange={setProject} search={searchProjects} placeholder="All projects in my scope" />
          </div>
          <Button variant="ghost" onClick={() => { const range = defaultRange(); setProject(null); setFrom(range.from); setTo(range.to); }}>
            Last 12 months
          </Button>
        </CardContent>
      </Card>

      {!summary || !overall ? (
        loading ? <Skeleton className="h-96 w-full" /> : <p className="py-10 text-center text-sm text-muted-foreground">The report could not be loaded.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Tile label="Incidents" value={number(overall.incidents)} hint={`${monthLabel(summary.from)} to ${monthLabel(summary.to)}`} />
            <Tile label="Lost-time injuries" value={number(overall.lti)} alert={overall.lti > 0} hint="Lost time and fatal" />
            <Tile label="Lost-time days" value={number(overall.lostTimeDays)} />
            <Tile label="Man-hours" value={number(overall.manHours)} hint={overall.manHours ? "From the man-hours register" : "None entered"} />
            <Tile label="LTIFR" value={rate(overall.ltifr)} hint="LTIs × 1,000,000 / man-hours" alert={(overall.ltifr ?? 0) > 0} />
            <Tile
              label="Open permits"
              value={number(summary.openPermits.total)}
              hint={summary.openPermits.expired ? `${summary.openPermits.expired} past validity` : "None past validity"}
              alert={summary.openPermits.expired > 0}
            />
          </div>

          {classes.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Incidents by classification</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {classes.map(c => (
                  <Pill key={c} tone={c === "lost_time" || c === "fatal" ? "red" : c === "unclassified" ? "gray" : "blue"}>
                    {c === "unclassified" ? "Unclassified" : INCIDENT_CLASSIFICATION_LABELS[c]}: {overall.byClassification[c]}
                  </Pill>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">By month</CardTitle>
              <CardDescription>Incident frequency and LTIFR per month. LTIFR needs the month&apos;s man-hours.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Month</TableHead>
                      <TableHead className="text-right">Incidents</TableHead>
                      <TableHead className="text-right">LTIs</TableHead>
                      <TableHead className="text-right">Lost days</TableHead>
                      <TableHead className="text-right">Man-hours</TableHead>
                      <TableHead className="text-right">LTIFR</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {summary.byMonth.map(row => (
                      <TableRow key={row.month}>
                        <TableCell className="whitespace-nowrap">{monthLabel(row.month)}</TableCell>
                        <TableCell className="text-right tabular-nums">{number(row.incidents)}</TableCell>
                        <TableCell className={`text-right tabular-nums ${row.lti ? "font-semibold text-destructive" : ""}`}>{number(row.lti)}</TableCell>
                        <TableCell className="text-right tabular-nums">{number(row.lostTimeDays)}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.manHours ? number(row.manHours) : <span className="text-muted-foreground">—</span>}</TableCell>
                        <TableCell className="text-right tabular-nums">{rate(row.ltifr)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">By project</CardTitle>
              <CardDescription>Incidents per project and month, with each project&apos;s LTIFR over the period.</CardDescription>
            </CardHeader>
            <CardContent>
              {summary.byProject.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No incidents or man-hours in this period.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Project</TableHead>
                        {summary.months.map(m => <TableHead key={m} className="whitespace-nowrap text-right">{monthLabel(m)}</TableHead>)}
                        <TableHead className="text-right">Total</TableHead>
                        <TableHead className="text-right">LTIs</TableHead>
                        <TableHead className="text-right">Man-hours</TableHead>
                        <TableHead className="text-right">LTIFR</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {summary.byProject.map(row => (
                        <TableRow key={row.project ?? "none"}>
                          <TableCell className="max-w-[220px] truncate font-medium">{row.name}</TableCell>
                          {summary.months.map(m => (
                            <TableCell key={m} className="text-right tabular-nums">
                              {row.months[m] ? row.months[m] : <span className="text-muted-foreground">·</span>}
                            </TableCell>
                          ))}
                          <TableCell className="text-right font-medium tabular-nums">{number(row.incidents)}</TableCell>
                          <TableCell className={`text-right tabular-nums ${row.lti ? "font-semibold text-destructive" : ""}`}>{number(row.lti)}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.manHours ? number(row.manHours) : <span className="text-muted-foreground">—</span>}</TableCell>
                          <TableCell className="text-right tabular-nums">{rate(row.ltifr)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Open permits by project</CardTitle>
                <CardDescription>Requested, approved and active permits today.</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.openPermits.byProject.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No open permits.</p>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Project</TableHead>
                          <TableHead className="text-right">Requested</TableHead>
                          <TableHead className="text-right">Approved</TableHead>
                          <TableHead className="text-right">Active</TableHead>
                          <TableHead className="text-right">Past validity</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {summary.openPermits.byProject.map(row => (
                          <TableRow key={row.project}>
                            <TableCell className="max-w-[200px] truncate">
                              <Link href={`/dashboard/safety/permits?project=${row.project}&projectName=${encodeURIComponent(row.name)}`} className="hover:text-[#970E2C] hover:underline">{row.name}</Link>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">{row.requested}</TableCell>
                            <TableCell className="text-right tabular-nums">{row.approved}</TableCell>
                            <TableCell className="text-right tabular-nums">{row.active}</TableCell>
                            <TableCell className={`text-right tabular-nums ${row.expired ? "font-semibold text-destructive" : ""}`}>{row.expired}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Open past validity</CardTitle>
                <CardDescription>Permits still open after their validity ended: close or cancel them.</CardDescription>
              </CardHeader>
              <CardContent>
                {summary.openPermits.expiredList.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No permits are open past their validity.</p>
                ) : (
                  <ul className="divide-y rounded-md border">
                    {summary.openPermits.expiredList.map(p => (
                      <li key={p._id}>
                        <Link href={`/dashboard/safety/permits/${p._id}`} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm hover:bg-muted/50">
                          <div className="min-w-0">
                            <p className="font-medium">{p.ptwNumber} · {PERMIT_TYPE_LABELS[p.type]}</p>
                            <p className="truncate text-xs text-muted-foreground">{p.project?.name} · {p.location}</p>
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <PermitStatusBadge status={p.status} />
                            <span className="text-xs text-destructive">Valid to {formatDateTime(p.validTo)}</span>
                          </div>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
