"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable, EmptyState, LoadingRows, Panel, StatusPill, Td, Th, Tr } from "@/components/projects/ui/primitives";
import { contractsAPI, type RABill } from "@/lib/api/contractsAPI";
import { ContractsHeader } from "@/components/contracts/ContractsHeader";
import { ContractSettingsPanel } from "@/components/contracts/ContractSettingsPanel";
import { RaBillCreateDialog } from "@/components/contracts/RaBillCreateDialog";
import { Pager } from "@/components/contracts/Pager";
import { formatDate, formatINR } from "@/components/contracts/format";
import { emptyPage, useContractLookups, useContractsPermissions, useLoad } from "@/components/contracts/useContracts";

export default function RaBillsPage() {
  const projectId = useParams().id as string;
  const router = useRouter();
  const perms = useContractsPermissions();
  const { lookups } = useContractLookups(projectId);
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const params = { project: projectId, status, page };
  const bills = useLoad(() => contractsAPI.listRaBills(params), JSON.stringify(params), "Could not load RA bills", emptyPage<RABill>());
  const openBill = (id: string) => router.push(`/dashboard/projects/${projectId}/ra-bills/${id}`);

  return (
    <div className="min-h-full bg-background">
      <ContractsHeader
        projectId={projectId}
        projectName={lookups?.project.name}
        current="ra-bills"
        title="Client RA bills"
        description="Running-account bills from verified measurements: deductions, GST, certification and receipts."
        actions={perms.canManageRa && (
          <Button size="sm" className="gap-1" disabled={!lookups} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New RA bill
          </Button>
        )}
      />

      <div className="space-y-4 p-6">
        <Panel
          title="Bills"
          actions={
            <Select value={status} onValueChange={value => { setStatus(value); setPage(1); }}>
              <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any status</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
                <SelectItem value="submitted">Submitted</SelectItem>
                <SelectItem value="certified">Certified</SelectItem>
                <SelectItem value="paid">Paid</SelectItem>
                <SelectItem value="cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          }
        >
          {!bills.data ? <LoadingRows /> : bills.data.items.length === 0 ? (
            <EmptyState icon={<FileText className="h-10 w-10" />} title="No RA bills yet"
              description="Verify measurements, then raise a bill for the period." />
          ) : (
            <>
              <DataTable>
                <thead>
                  <tr>
                    <Th>RA no.</Th>
                    <Th>Bill no.</Th>
                    <Th>Period</Th>
                    <Th align="right">Gross claimed</Th>
                    <Th align="right">Certified</Th>
                    <Th align="right">Net receivable</Th>
                    <Th align="right">Received</Th>
                    <Th>Status</Th>
                  </tr>
                </thead>
                <tbody>
                  {bills.data.items.map(bill => {
                    const totals = bill.certified ?? bill.claimed;
                    return (
                      <Tr key={bill._id} onClick={() => openBill(bill._id)}>
                        <Td className="font-medium">{bill.raNumber}</Td>
                        <Td className="font-mono text-xs">{bill.billNumber || "—"}</Td>
                        <Td>{formatDate(bill.periodFrom)} – {formatDate(bill.periodTo)}</Td>
                        <Td align="right">{formatINR(bill.claimed.gross)}</Td>
                        <Td align="right">{bill.certified ? formatINR(bill.certified.gross) : "—"}</Td>
                        <Td align="right">{formatINR(totals.netReceivable)}</Td>
                        <Td align="right">{formatINR(bill.receivedAmount)}</Td>
                        <Td><StatusPill status={bill.status} /></Td>
                      </Tr>
                    );
                  })}
                </tbody>
              </DataTable>
              <Pager page={bills.data.pagination.page} pages={bills.data.pagination.pages} total={bills.data.pagination.total} onPage={setPage} />
            </>
          )}
        </Panel>

        <ContractSettingsPanel projectId={projectId} canManage={perms.canManageRa} />
      </div>

      {lookups && (
        <RaBillCreateDialog
          open={creating}
          projectId={projectId}
          boqs={lookups.boqs}
          onClose={() => setCreating(false)}
          onCreated={bill => { setCreating(false); openBill(bill._id); }}
        />
      )}
    </div>
  );
}
