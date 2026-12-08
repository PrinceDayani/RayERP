"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import toast from "react-hot-toast";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { searchQualityProjects } from "@/components/quality/pickers";
import { TEST_KIND_LABELS, errorMessage, qualityAPI, type PickerOption, type QualitySummary } from "@/lib/api/qualityAPI";

const pct = (rate: number | null) => (rate === null ? "—" : `${rate}%`);

function Tile({ label, value, detail, href }: { label: string; value: string; detail: string; href?: string }) {
  const body = (
    <Card className={href ? "transition-colors hover:border-[#970E2C]/40" : ""}>
      <CardContent className="space-y-1 p-4">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </CardContent>
    </Card>
  );
  return href ? <Link href={href}>{body}</Link> : body;
}

export default function QualityOverviewPage() {
  const [project, setProject] = useState<PickerOption | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [summary, setSummary] = useState<QualitySummary | null>(null);

  const load = useCallback(async () => {
    setSummary(null);
    try {
      setSummary(await qualityAPI.summary({ project: project?.id, from, to }));
    } catch (error) {
      toast.error(errorMessage(error, "Could not load the quality report"));
    }
  }, [project, from, to]);

  useEffect(() => { load(); }, [load]);

  const s = summary;
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[240px] flex-1 space-y-1.5">
            <Label>Project</Label>
            <SearchPicker value={project} onChange={setProject} search={searchQualityProjects} placeholder="All projects in my scope" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="q-from">From</Label>
            <Input id="q-from" type="date" value={from} onChange={e => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="q-to">To</Label>
            <Input id="q-to" type="date" value={to} onChange={e => setTo(e.target.value)} />
          </div>
          {(project || from || to) && (
            <Button variant="ghost" onClick={() => { setProject(null); setFrom(""); setTo(""); }}>Clear</Button>
          )}
        </CardContent>
      </Card>

      {!s ? (
        <Skeleton className="h-96 w-full" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Tile
              label="Inspection pass rate"
              value={pct(s.inspectionPassRate.overall.rate)}
              detail={`${s.inspectionPassRate.overall.passed} of ${s.inspectionPassRate.overall.total} inspections approved`}
              href="/dashboard/quality/inspections"
            />
            <Tile
              label="Open NCRs"
              value={String(s.openNcrsByAge.total)}
              detail="Not yet closed, any age"
              href="/dashboard/quality/ncrs?status=active"
            />
            <Tile
              label="Test failure rate"
              value={pct(s.testFailureRate.overall.rate)}
              detail={`${s.testFailureRate.overall.failed} of ${s.testFailureRate.overall.total} decided tests failed`}
              href="/dashboard/quality/tests?result=fail"
            />
          </div>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Inspection pass rate by project</CardTitle>
              <CardDescription>Approved and approved-with-comments out of every inspection with a recorded result.</CardDescription>
            </CardHeader>
            <CardContent>
              {s.inspectionPassRate.byProject.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No inspections recorded in this period.</p>
              ) : (
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Project</TableHead>
                        <TableHead className="text-right">Inspected</TableHead>
                        <TableHead className="text-right">Approved</TableHead>
                        <TableHead className="text-right">With comments</TableHead>
                        <TableHead className="text-right">Rejected</TableHead>
                        <TableHead className="text-right">Pass rate</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {s.inspectionPassRate.byProject.map(row => (
                        <TableRow key={row.project}>
                          <TableCell className="font-medium">{row.name}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.total}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.approved}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.approvedWithComments}</TableCell>
                          <TableCell className="text-right tabular-nums">{row.rejected}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums">{pct(row.rate)}</TableCell>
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
                <CardTitle className="text-base">Open NCRs by age</CardTitle>
                <CardDescription>Days since each NCR was raised.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="overflow-x-auto rounded-md border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Age</TableHead>
                        <TableHead className="text-right">Minor</TableHead>
                        <TableHead className="text-right">Major</TableHead>
                        <TableHead className="text-right">Critical</TableHead>
                        <TableHead className="text-right">Total</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {s.openNcrsByAge.buckets.map(b => (
                        <TableRow key={b.label}>
                          <TableCell>{b.label}</TableCell>
                          <TableCell className="text-right tabular-nums">{b.minor}</TableCell>
                          <TableCell className="text-right tabular-nums">{b.major}</TableCell>
                          <TableCell className="text-right tabular-nums">{b.critical}</TableCell>
                          <TableCell className="text-right font-medium tabular-nums">{b.total}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                {s.openNcrsByAge.byProject.length > 0 && (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Project</TableHead>
                          <TableHead className="text-right">Open</TableHead>
                          <TableHead className="text-right">Oldest (days)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {s.openNcrsByAge.byProject.map(row => (
                          <TableRow key={row.project}>
                            <TableCell className="font-medium">{row.name}</TableCell>
                            <TableCell className="text-right tabular-nums">{row.open}</TableCell>
                            <TableCell className="text-right tabular-nums">{row.oldestDays}</TableCell>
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
                <CardTitle className="text-base">Test failure rate</CardTitle>
                <CardDescription>Failed out of tests with a pass or fail verdict.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {s.testFailureRate.byKind.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">No decided tests in this period.</p>
                ) : (
                  <>
                    <div className="overflow-x-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Test</TableHead>
                            <TableHead className="text-right">Decided</TableHead>
                            <TableHead className="text-right">Failed</TableHead>
                            <TableHead className="text-right">Failure rate</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {s.testFailureRate.byKind.map(row => (
                            <TableRow key={row.kind}>
                              <TableCell>{TEST_KIND_LABELS[row.kind] ?? row.kind}</TableCell>
                              <TableCell className="text-right tabular-nums">{row.total}</TableCell>
                              <TableCell className="text-right tabular-nums">{row.failed}</TableCell>
                              <TableCell className="text-right font-medium tabular-nums">{pct(row.rate)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <div className="overflow-x-auto rounded-md border">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Project</TableHead>
                            <TableHead className="text-right">Decided</TableHead>
                            <TableHead className="text-right">Failed</TableHead>
                            <TableHead className="text-right">Failure rate</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {s.testFailureRate.byProject.map(row => (
                            <TableRow key={row.project}>
                              <TableCell className="font-medium">{row.name}</TableCell>
                              <TableCell className="text-right tabular-nums">{row.total}</TableCell>
                              <TableCell className="text-right tabular-nums">{row.failed}</TableCell>
                              <TableCell className="text-right font-medium tabular-nums">{pct(row.rate)}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
