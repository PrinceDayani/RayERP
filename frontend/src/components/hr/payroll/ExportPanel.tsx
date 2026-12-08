"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { AlertTriangle, Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { errorMessage, payrollAPI, saveBlob, type ExportFile, type ExportType } from "@/lib/api/hr/payrollAPI";

const EXPORTS: { type: ExportType; label: string; hint: string }[] = [
  { type: "ecr", label: "EPFO ECR", hint: "ECR v2 text for the EPFO portal; members without a UAN are left out" },
  { type: "esi", label: "ESI contribution", hint: "Monthly contribution CSV for the ESIC portal" },
  { type: "pt-tds", label: "PT & TDS summary", hint: "Professional Tax and TDS deducted per employee" },
  { type: "bank", label: "Bank transfer", hint: "Net pay with account number and IFSC" },
];

/** Statutory and bank files of a posted run, with the employees each file leaves out. */
export function ExportPanel({ runId }: { runId: string }) {
  const [busy, setBusy] = useState<ExportType | null>(null);
  const [last, setLast] = useState<{ label: string; file: ExportFile } | null>(null);

  const build = async (type: ExportType, label: string) => {
    setBusy(type);
    try {
      const file = await payrollAPI.exportRun(runId, type);
      saveBlob(new Blob([file.content], { type: file.mimeType }), file.filename);
      setLast({ label, file });
      toast.success(`${file.filename}: ${file.rows} row(s)`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not build the file"));
    } finally {
      setBusy(null);
    }
  };

  const issues = last ? [...last.file.skipped.map(i => ({ ...i, kind: "Left out" })), ...last.file.warnings.map(i => ({ ...i, kind: "Check" }))] : [];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Exports</CardTitle>
        <CardDescription>Files for statutory returns and the salary bank transfer.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {EXPORTS.map(x => (
            <Button key={x.type} variant="outline" className="h-auto flex-col items-start gap-1 p-3 text-left" disabled={!!busy} onClick={() => build(x.type, x.label)}>
              <span className="flex items-center gap-2 font-medium">
                {busy === x.type ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {x.label}
              </span>
              <span className="whitespace-normal text-xs font-normal text-muted-foreground">{x.hint}</span>
            </Button>
          ))}
        </div>
        {last && (
          <div className="space-y-2 text-sm">
            <p className="text-muted-foreground">{last.label}: {last.file.rows} row(s) in {last.file.filename}.</p>
            {issues.length > 0 && (
              <div className="rounded-lg border border-amber-300 dark:border-amber-800">
                <p className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-3 py-2 font-medium text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
                  <AlertTriangle className="h-4 w-4" /> {issues.length} employee(s) need attention
                </p>
                <ul className="divide-y">
                  {issues.map((i, idx) => (
                    <li key={`${i.employeeId}-${idx}`} className="flex flex-wrap justify-between gap-2 px-3 py-1.5">
                      <span>{i.name} <span className="text-xs text-muted-foreground">{i.employeeId}</span></span>
                      <span className="text-xs text-muted-foreground">{i.kind}: {i.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
