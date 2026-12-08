"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { AlertOctagon, ArrowLeft, Download, Loader2, Pencil, Upload } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePermissions } from "@/hooks/usePermissions";
import { Field, Pill } from "@/components/quality/common";
import { RaiseNcrDialog } from "@/components/quality/RaiseNcrDialog";
import { NcrStatusBadge, TestResultBadge } from "@/components/quality/QualityBadges";
import { parseReadings } from "@/components/quality/TestFormDialog";
import {
  MAX_UPLOAD_BYTES, REPORT_ACCEPT, TEST_KIND_LABELS, dayInput, downloadProtected, errorMessage, formatDateTime, formatDay,
  qualityAPI, todayInput, type MaterialTest, type TestRow
} from "@/lib/api/qualityAPI";

const limitText = (row: TestRow, unit: string) => {
  const parts = [row.specMin !== undefined && row.specMin !== null ? `≥ ${row.specMin}` : "", row.specMax !== undefined && row.specMax !== null ? `≤ ${row.specMax}` : ""].filter(Boolean);
  return parts.length ? `${parts.join(", ")} ${unit}` : "—";
};

export default function TestDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = usePermissions();
  const canInspect = hasPermission("quality.inspect");

  const [test, setTest] = useState<MaterialTest | null>(null);
  const [missing, setMissing] = useState(false);
  const [editingRow, setEditingRow] = useState<TestRow | null>(null);
  const [readings, setReadings] = useState("");
  const [testedOn, setTestedOn] = useState("");
  const [lab, setLab] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [raising, setRaising] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      setTest(await qualityAPI.test(id));
    } catch (error: any) {
      if (error?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the test"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const openRow = (row: TestRow) => {
    setEditingRow(row);
    setReadings(row.observed.join(", "));
    setTestedOn(dayInput(row.testedOn) || todayInput());
    setLab(test?.lab ?? "");
  };

  const saveRow = async () => {
    if (!editingRow) return;
    const observed = parseReadings(readings);
    if (!observed || !observed.length) {
      toast.error("Enter the readings as numbers, separated by commas");
      return;
    }
    setSaving(true);
    try {
      setTest(await qualityAPI.recordTestRow(id, editingRow._id, observed, testedOn, lab.trim() !== (test?.lab ?? "") ? lab.trim() : undefined));
      setEditingRow(null);
      toast.success("Readings recorded");
    } catch (error) {
      toast.error(errorMessage(error, "Could not record the readings"));
    } finally {
      setSaving(false);
    }
  };

  const uploadReport = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      toast.error("Files must be 10 MB or smaller");
      return;
    }
    setUploading(true);
    try {
      setTest(await qualityAPI.uploadTestReport(id, file));
      toast.success("Lab report uploaded");
    } catch (error) {
      toast.error(errorMessage(error, "Could not upload the report"));
    } finally {
      setUploading(false);
    }
  };

  const downloadReport = async () => {
    if (!test?.report) return;
    try {
      const ext = test.report.mimeType === "application/pdf" ? "pdf" : test.report.mimeType.split("/")[1] || "file";
      await downloadProtected(qualityAPI.testReportUrl(id), `${test.testNumber}-report.${ext === "jpeg" ? "jpg" : ext}`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not download the report"));
    }
  };

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This test does not exist or is outside your projects. <Link href="/dashboard/quality/tests" className="text-[#970E2C] underline">Back to tests</Link>
        </CardContent>
      </Card>
    );
  }
  if (!test) return <Skeleton className="h-96 w-full" />;

  const today = todayInput();
  const editable = canInspect && !test.ncr;
  const cube = test.kind === "concrete_cube";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/quality/tests" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Material tests
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{test.testNumber} · {test.title}</h2>
            <TestResultBadge result={test.result} />
          </div>
        </div>
        {canInspect && test.result === "fail" && !test.ncr && (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setRaising(true)}>
            <AlertOctagon className="h-4 w-4" /> Raise NCR
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3"><CardTitle className="text-base">Sample</CardTitle></CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Project">{test.project?.name}</Field>
            <Field label="Kind">{TEST_KIND_LABELS[test.kind]}{test.testType ? ` · ${test.testType.name}` : ""}</Field>
            <Field label="Sample ID">{test.sampleId}</Field>
            <Field label="Location">{test.location}</Field>
            <Field label="Date cast">{test.castDate && formatDay(test.castDate)}</Field>
            <Field label="Date sampled">{test.sampledOn && formatDay(test.sampledOn)}</Field>
            <Field label="Lab">{test.lab}</Field>
            <Field label="Unit">{test.unit}</Field>
            <Field label="Recorded by">{`${test.createdBy?.name ?? ""} · ${formatDay(test.createdAt)}`}</Field>
            {test.ncr && (
              <Field label="NCR">
                <Link href={`/dashboard/quality/ncrs/${test.ncr._id}`} className="inline-flex items-center gap-2 text-[#970E2C] hover:underline">
                  {test.ncr.ncrNumber} <NcrStatusBadge status={test.ncr.status} />
                </Link>
              </Field>
            )}
            {test.remarks && <Field label="Remarks" wide><span className="whitespace-pre-wrap">{test.remarks}</span></Field>}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Readings</CardTitle>
          <CardDescription>
            {cube
              ? "The oldest age decides the result; earlier crushes are indicative."
              : "Every line must pass for the test to pass."}
            {test.ncr ? " Readings are locked because an NCR was raised; record a new test instead." : ""}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Line</TableHead>
                  {cube && <TableHead>Due</TableHead>}
                  <TableHead>Specified</TableHead>
                  <TableHead>Readings</TableHead>
                  <TableHead className="text-right">Average</TableHead>
                  <TableHead>Verdict</TableHead>
                  <TableHead>Tested</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {test.rows.map(row => {
                  const due = dayInput(row.dueDate);
                  return (
                    <TableRow key={row._id}>
                      <TableCell className="font-medium">{row.label}</TableCell>
                      {cube && (
                        <TableCell className="whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            {formatDay(row.dueDate)}
                            {!row.testedOn && due && due < today && <Pill tone="red">Overdue</Pill>}
                            {!row.testedOn && due === today && <Pill tone="amber">Today</Pill>}
                          </div>
                        </TableCell>
                      )}
                      <TableCell className="whitespace-nowrap">{limitText(row, test.unit)}</TableCell>
                      <TableCell className="tabular-nums">{row.observed.length ? row.observed.join(", ") : <span className="text-muted-foreground">—</span>}</TableCell>
                      <TableCell className="text-right tabular-nums">{row.average ?? "—"}</TableCell>
                      <TableCell>
                        {row.passed === true && <Pill tone="green">Pass</Pill>}
                        {row.passed === false && <Pill tone="red">Fail</Pill>}
                        {row.passed === undefined && row.observed.length > 0 && <Pill tone="gray">Indicative</Pill>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-xs">
                        {row.testedOn ? `${formatDay(row.testedOn)}${row.recordedBy ? ` · ${row.recordedBy.name}` : ""}` : <span className="text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell className="text-right">
                        {editable && (
                          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => openRow(row)}>
                            <Pencil className="h-3.5 w-3.5" /> {row.observed.length ? "Correct" : "Record"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Lab report</CardTitle>
          <CardDescription>PDF or image, up to 10 MB. A new upload replaces the previous report.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3">
          {test.report ? (
            <>
              <span className="text-sm">
                {test.report.originalName || "Report"} · {formatDateTime(test.report.uploadedAt)}
              </span>
              <Button variant="outline" size="sm" className="gap-1.5" onClick={downloadReport}>
                <Download className="h-4 w-4" /> Download
              </Button>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">No report uploaded.</span>
          )}
          {canInspect && (
            <>
              <input ref={fileInput} type="file" accept={REPORT_ACCEPT} className="hidden" onChange={e => uploadReport(e.target.files?.[0])} />
              <Button variant="outline" size="sm" className="gap-1.5" disabled={uploading} onClick={() => fileInput.current?.click()}>
                {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                {test.report ? "Replace" : "Upload"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!editingRow} onOpenChange={open => { if (!open) setEditingRow(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Readings: {editingRow?.label}</DialogTitle>
            <DialogDescription>
              Specified {editingRow ? limitText(editingRow, test.unit) : ""}. The average of the readings is compared with it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="row-readings">Readings ({test.unit}) *</Label>
              <Input id="row-readings" value={readings} placeholder="e.g. 26.4, 27.1, 25.9" onChange={e => setReadings(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="row-tested">Tested on</Label>
              <Input id="row-tested" type="date" max={today} value={testedOn} onChange={e => setTestedOn(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="row-lab">Lab</Label>
              <Input id="row-lab" value={lab} maxLength={120} onChange={e => setLab(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingRow(null)}>Back</Button>
            <Button onClick={saveRow} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save readings
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <RaiseNcrDialog
        open={raising}
        description={`An NCR prefilled from ${test.testNumber} with the failed lines and their averages.`}
        onClose={() => setRaising(false)}
        raise={severity => qualityAPI.raiseNcrFromTest(id, severity)}
      />
    </div>
  );
}
