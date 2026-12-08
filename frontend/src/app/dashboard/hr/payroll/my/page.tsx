"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Download, Loader2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  errorMessage, formatINR, payrollAPI, periodLabel, saveBlob, type Pagination, type PayslipSummary
} from "@/lib/api/hr/payrollAPI";
import { Pager } from "@/components/hr/payroll/ActionDialogs";
import { PayslipDialog } from "@/components/hr/payroll/PayslipView";

// Self-service: the signed-in employee's posted and paid payslips only.
export default function MyPayslipsPage() {
  const [page, setPage] = useState(1);
  const [slips, setSlips] = useState<PayslipSummary[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [openSlip, setOpenSlip] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const load = useCallback(async () => {
    setSlips(null);
    try {
      const result = await payrollAPI.listMyPayslips(page);
      setSlips(result.data);
      setPagination(result.pagination);
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response?.status;
      if (status === 403) setBlocked(errorMessage(error, "No employee record is linked to your account"));
      else toast.error(errorMessage(error, "Could not load your payslips"));
      setSlips([]);
    }
  }, [page]);

  useEffect(() => { load(); }, [load]);

  const download = async (slip: PayslipSummary) => {
    setDownloading(slip._id);
    try {
      const pdf = await payrollAPI.downloadMyPayslip(slip._id);
      saveBlob(pdf, `Payslip_${slip.employeeSnapshot.employeeId}_${slip.year}-${String(slip.month).padStart(2, "0")}.pdf`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not download the payslip"));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">My payslips</CardTitle>
        <CardDescription>Payslips appear here once the month&apos;s payroll is posted.</CardDescription>
      </CardHeader>
      <CardContent>
        {blocked ? (
          <p className="py-6 text-sm text-muted-foreground">{blocked}. Payslips are issued against employee records; contact HR.</p>
        ) : !slips ? (
          <Skeleton className="h-48 w-full" />
        ) : slips.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">No payslips yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Paid days</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Deductions</TableHead>
                  <TableHead className="text-right">Net pay</TableHead>
                  <TableHead className="w-16" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {slips.map(s => (
                  <TableRow key={s._id} className="cursor-pointer" onClick={() => setOpenSlip(s._id)}>
                    <TableCell className="font-medium">{periodLabel(s.year, s.month)}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.days.payableDays}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(s.grossEarnings)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatINR(s.totalDeductions)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatINR(s.netPay)}</TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon" aria-label={`Download payslip for ${periodLabel(s.year, s.month)}`}
                        disabled={downloading === s._id}
                        onClick={e => { e.stopPropagation(); download(s); }}>
                        {downloading === s._id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} onPage={setPage} />
      </CardContent>
      <PayslipDialog payslipId={openSlip} mine onClose={() => setOpenSlip(null)} />
    </Card>
  );
}
