"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { FileText, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, EmptyState, LoadingRows, Panel, StatRow, StatTile, StatusPill, Td, Th, Tr } from "@/components/projects/ui/primitives";
import { contractsAPI, type SubBill } from "@/lib/api/contractsAPI";
import { ContractsHeader } from "@/components/contracts/ContractsHeader";
import { SubBillCreateDialog } from "@/components/contracts/SubBillCreateDialog";
import { LabourPanel } from "@/components/contracts/LabourPanel";
import { Pager } from "@/components/contracts/Pager";
import { formatDate, formatINR, refName } from "@/components/contracts/format";
import { emptyPage, useContractLookups, useContractsPermissions, useLoad } from "@/components/contracts/useContracts";

export default function SubcontractPage() {
  const projectId = useParams().id as string;
  const router = useRouter();
  const perms = useContractsPermissions();
  const { lookups } = useContractLookups(projectId);
  const [tab, setTab] = useState("bills");
  const [workOrder, setWorkOrder] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);

  const params = { project: projectId, workOrder, status, page };
  const canSeeBills = perms.canManageSub || perms.canApproveSub;
  const bills = useLoad(
    () => (canSeeBills ? contractsAPI.listSubBills(params) : Promise.resolve(emptyPage<SubBill>())),
    JSON.stringify({ ...params, canSeeBills }), "Could not load subcontractor bills", emptyPage<SubBill>()
  );
  const selectedWo = lookups?.workOrders.find(w => w._id === workOrder);
  const openBill = (id: string) => router.push(`/dashboard/projects/${projectId}/subcontract/${id}`);

  return (
    <div className="min-h-full bg-background">
      <ContractsHeader
        projectId={projectId}
        projectName={lookups?.project.name}
        current="subcontract"
        title="Subcontract"
        description="Subcontractor RA bills against work orders, and daily contract labour."
        actions={perms.canManageSub && tab === "bills" && (
          <Button size="sm" className="gap-1" disabled={!lookups} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New subcontractor bill
          </Button>
        )}
      />

      <div className="space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={workOrder} onValueChange={value => { setWorkOrder(value); setPage(1); }}>
            <SelectTrigger className="w-80"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All work orders</SelectItem>
              {(lookups?.workOrders || []).map(w => <SelectItem key={w._id} value={w._id}>{w.woNumber} — {w.subcontractorName}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        {selectedWo && (
          <StatRow>
            <StatTile label="Work order value" value={formatINR(selectedWo.totalAmount)} hint={selectedWo.title} />
            <StatTile label="Paid" value={formatINR(selectedWo.totalPaid)} />
            <StatTile label="Retention" value={`${selectedWo.retentionPercentage}%`} />
            <StatTile label="Status" value={<StatusPill status={selectedWo.status} />} />
          </StatRow>
        )}

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="bills">Bills</TabsTrigger>
            <TabsTrigger value="labour">Labour</TabsTrigger>
          </TabsList>

          <TabsContent value="bills">
            <Panel
              title="Subcontractor bills"
              actions={
                <Select value={status} onValueChange={value => { setStatus(value); setPage(1); }}>
                  <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any status</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="submitted">Submitted</SelectItem>
                    <SelectItem value="approved">Approved</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              }
            >
              {!canSeeBills ? (
                <p className="text-sm text-muted-foreground">Subcontractor bills need the subcontract.manage or subcontract.approve permission.</p>
              ) : !bills.data ? <LoadingRows /> : bills.data.items.length === 0 ? (
                <EmptyState icon={<FileText className="h-10 w-10" />} title="No subcontractor bills"
                  description="Verify subcontract measurements on a work order, then raise its bill." />
              ) : (
                <>
                  <DataTable>
                    <thead>
                      <tr>
                        <Th>Bill no.</Th><Th>Work order</Th><Th>Subcontractor</Th><Th>Period</Th>
                        <Th align="right">Gross</Th><Th align="right">Net payable</Th><Th align="right">Paid</Th><Th>Status</Th>
                      </tr>
                    </thead>
                    <tbody>
                      {bills.data.items.map(bill => (
                        <Tr key={bill._id} onClick={() => openBill(bill._id)}>
                          <Td className="font-mono text-xs">{bill.billNumber || `Draft ${bill.sequence}`}</Td>
                          <Td>{refName(bill.workOrder, "woNumber")}</Td>
                          <Td>{bill.subcontractorName}</Td>
                          <Td>{formatDate(bill.periodFrom)} – {formatDate(bill.periodTo)}</Td>
                          <Td align="right">{formatINR(bill.totals.gross)}</Td>
                          <Td align="right">{formatINR(bill.totals.netPayable)}</Td>
                          <Td align="right">{formatINR(bill.paidAmount)}</Td>
                          <Td><StatusPill status={bill.status} /></Td>
                        </Tr>
                      ))}
                    </tbody>
                  </DataTable>
                  <Pager page={bills.data.pagination.page} pages={bills.data.pagination.pages} total={bills.data.pagination.total} onPage={setPage} />
                </>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="labour">
            <LabourPanel projectId={projectId} workOrders={lookups?.workOrders || []} canRecord={perms.canRecordLabour} />
          </TabsContent>
        </Tabs>
      </div>

      {lookups && (
        <SubBillCreateDialog
          open={creating}
          workOrders={lookups.workOrders}
          initialWorkOrder={workOrder !== "all" ? workOrder : undefined}
          onClose={() => setCreating(false)}
          onCreated={bill => { setCreating(false); openBill(bill._id); }}
        />
      )}
    </div>
  );
}
