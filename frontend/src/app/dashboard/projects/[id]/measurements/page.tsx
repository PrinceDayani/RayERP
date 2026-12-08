"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Plus, Ruler } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable, EmptyState, LoadingRows, Panel, StatusPill, Td, Th, Tr } from "@/components/projects/ui/primitives";
import { contractsAPI, contractsError, type Measurement } from "@/lib/api/contractsAPI";
import { ContractsHeader } from "@/components/contracts/ContractsHeader";
import { MeasurementDialog } from "@/components/contracts/MeasurementDialog";
import { MeasurementDetailDialog } from "@/components/contracts/MeasurementDetailDialog";
import { Pager } from "@/components/contracts/Pager";
import { formatDate, formatQty, refName } from "@/components/contracts/format";
import { emptyPage, useContractLookups, useContractsPermissions, useLoad } from "@/components/contracts/useContracts";

function MeasurementTable({ items, onOpen, showStatus = true }: { items: Measurement[]; onOpen: (entry: Measurement) => void; showStatus?: boolean }) {
  return (
    <DataTable>
      <thead>
        <tr>
          <Th>MB no.</Th>
          <Th>Date</Th>
          <Th>Item</Th>
          <Th>Location</Th>
          <Th align="right">Quantity</Th>
          <Th>Measured by</Th>
          <Th>For</Th>
          {showStatus && <Th>Status</Th>}
          <Th>Billed</Th>
        </tr>
      </thead>
      <tbody>
        {items.map(entry => (
          <Tr key={entry._id} onClick={() => onOpen(entry)}>
            <Td className="font-mono text-xs">{entry.mbNumber}</Td>
            <Td>{formatDate(entry.date)}</Td>
            <Td className="max-w-xs">
              <span className="font-medium">{entry.itemCode}</span>{" "}
              <span className="text-muted-foreground line-clamp-1">{entry.itemDescription}</span>
            </Td>
            <Td>{entry.location || "—"}</Td>
            <Td align="right">{formatQty(entry.quantity)} {entry.unit}</Td>
            <Td>{refName(entry.measuredBy) || "—"}</Td>
            <Td>{entry.scope === "client" ? "Client" : refName(entry.workOrder, "subcontractorName") || "Subcontract"}</Td>
            {showStatus && <Td><StatusPill status={entry.status} /></Td>}
            <Td>{entry.raBill || entry.subcontractBill ? <StatusPill tone="success" label="Billed" /> : "—"}</Td>
          </Tr>
        ))}
      </tbody>
    </DataTable>
  );
}

export default function MeasurementsPage() {
  const projectId = useParams().id as string;
  const perms = useContractsPermissions();
  const { lookups, reload: reloadLookups } = useContractLookups(projectId);

  const [tab, setTab] = useState("book");
  const [status, setStatus] = useState("all");
  const [scope, setScope] = useState("all");
  const [page, setPage] = useState(1);
  const [queuePage, setQueuePage] = useState(1);
  const [editing, setEditing] = useState<Measurement | null>(null);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<Measurement | null>(null);

  const bookParams = { project: projectId, status, scope, page };
  const book = useLoad(() => contractsAPI.listMeasurements(bookParams), JSON.stringify(bookParams), "Could not load measurements", emptyPage<Measurement>());
  const queueParams = { project: projectId, status: "submitted", page: queuePage };
  const queue = useLoad(() => contractsAPI.listMeasurements(queueParams), JSON.stringify(queueParams), "Could not load the verification queue", emptyPage<Measurement>());

  const refresh = async () => {
    book.reload();
    queue.reload();
    reloadLookups();
    if (selected) {
      try {
        setSelected(await contractsAPI.getMeasurement(selected._id));
      } catch (error) {
        setSelected(null);
        if ((error as { response?: { status?: number } })?.response?.status !== 404) toast.error(contractsError(error, "Could not reload the entry"));
      }
    }
  };

  const open = async (entry: Measurement) => {
    try {
      setSelected(await contractsAPI.getMeasurement(entry._id));
    } catch (error) {
      toast.error(contractsError(error, "Could not load the entry"));
    }
  };

  const pending = queue.data?.pagination.total ?? 0;

  return (
    <div className="min-h-full bg-background">
      <ContractsHeader
        projectId={projectId}
        projectName={lookups?.project.name}
        current="measurements"
        title="Measurement book"
        description="Record measured quantities against BOQ items or work-order items; verified client entries drive executed quantities and RA bills."
        actions={perms.canMeasure && (
          <Button size="sm" className="gap-1" disabled={!lookups} onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Record measurement
          </Button>
        )}
      />

      <div className="space-y-4 p-6">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="book">Measurement book</TabsTrigger>
            <TabsTrigger value="queue">Verify queue{pending ? ` (${pending})` : ""}</TabsTrigger>
          </TabsList>

          <TabsContent value="book">
            <Panel
              title="Entries"
              actions={
                <div className="flex flex-wrap gap-2">
                  <Select value={scope} onValueChange={value => { setScope(value); setPage(1); }}>
                    <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Client and subcontract</SelectItem>
                      <SelectItem value="client">Client only</SelectItem>
                      <SelectItem value="subcontract">Subcontract only</SelectItem>
                    </SelectContent>
                  </Select>
                  <Select value={status} onValueChange={value => { setStatus(value); setPage(1); }}>
                    <SelectTrigger className="h-8 w-36"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any status</SelectItem>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="submitted">Submitted</SelectItem>
                      <SelectItem value="verified">Verified</SelectItem>
                      <SelectItem value="rejected">Rejected</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              }
            >
              {!book.data ? <LoadingRows /> : book.data.items.length === 0 ? (
                <EmptyState icon={<Ruler className="h-10 w-10" />} title="No measurements yet"
                  description="Record what was measured on site against a BOQ item or a work-order item." />
              ) : (
                <>
                  <MeasurementTable items={book.data.items} onOpen={open} />
                  <Pager page={book.data.pagination.page} pages={book.data.pagination.pages} total={book.data.pagination.total} onPage={setPage} />
                </>
              )}
            </Panel>
          </TabsContent>

          <TabsContent value="queue">
            <Panel title="Waiting for verification" description={perms.canVerify ? "Open an entry to verify or reject it. You cannot verify entries you measured or recorded." : "Entries submitted for verification."}>
              {!queue.data ? <LoadingRows /> : queue.data.items.length === 0 ? (
                <EmptyState title="Nothing to verify" description="Submitted measurements appear here." />
              ) : (
                <>
                  <MeasurementTable items={queue.data.items} onOpen={open} showStatus={false} />
                  <Pager page={queue.data.pagination.page} pages={queue.data.pagination.pages} total={queue.data.pagination.total} onPage={setQueuePage} />
                </>
              )}
            </Panel>
          </TabsContent>
        </Tabs>
      </div>

      {lookups && (
        <MeasurementDialog
          open={creating || !!editing}
          projectId={projectId}
          lookups={lookups}
          entry={editing}
          currentUserId={perms.userId}
          onClose={() => { setCreating(false); setEditing(null); }}
          onSaved={saved => {
            setCreating(false);
            setEditing(null);
            book.reload();
            queue.reload();
            open(saved);
          }}
        />
      )}

      <MeasurementDetailDialog
        entry={editing ? null : selected}
        onClose={() => setSelected(null)}
        onEdit={entry => setEditing(entry)}
        onChanged={refresh}
      />
    </div>
  );
}
