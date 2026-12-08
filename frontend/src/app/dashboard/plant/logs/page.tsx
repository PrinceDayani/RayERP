"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { CheckCheck, Loader2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { plantAPI, plantError, type EquipmentLog } from "@/lib/api/plantAPI";
import { LogFormDialog } from "@/components/plant/LogFormDialog";
import { LogTable } from "@/components/plant/LogTable";
import { Pager } from "@/components/plant/Pager";
import { emptyPage, useLoad, useLookup } from "@/components/plant/useLookup";
import { useLogActions } from "@/components/plant/useLogActions";
import { usePlantPermissions } from "@/components/plant/usePlantPermissions";

function Loading() {
  return <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div>;
}

// Submitted logs awaiting approval, with bulk approval.
function ApprovalQueue({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [approving, setApproving] = useState(false);
  const { data } = useLoad(
    () => plantAPI.listLogs({ status: "submitted", page }),
    `${page}:${version}`,
    "Could not load the approval queue",
    emptyPage<EquipmentLog>()
  );
  const { actions, dialogs } = useLogActions(onChanged);

  const approveSelected = async () => {
    setApproving(true);
    try {
      const result = await plantAPI.approveLogs(Array.from(selected));
      if (result.approved) toast.success(`${result.approved} log(s) approved`);
      if (result.failed.length) {
        toast.error(`${result.failed.length} not approved: ${result.failed.slice(0, 3).map(f => f.message).join("; ")}`, { duration: 6000 });
      }
      setSelected(new Set());
      onChanged();
    } catch (error) {
      toast.error(plantError(error, "Could not approve the logs"));
    } finally {
      setApproving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <CardTitle className="text-base">Awaiting approval</CardTitle>
          <CardDescription>Approving a log posts its fuel cost to the project. You cannot approve logs you entered yourself.</CardDescription>
        </div>
        <Button size="sm" className="gap-1.5" disabled={selected.size === 0 || approving} onClick={approveSelected}>
          {approving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCheck className="h-4 w-4" />}
          Approve selected{selected.size ? ` (${selected.size})` : ""}
        </Button>
      </CardHeader>
      <CardContent>
        {!data ? <Loading /> : data.items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No logs are waiting for approval.</p>
        ) : (
          <>
            <LogTable logs={data.items} actions={actions} selected={selected} onSelect={setSelected} />
            <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={p => { setPage(p); setSelected(new Set()); }} />
          </>
        )}
      </CardContent>
      {dialogs}
    </Card>
  );
}

// Every log the user can see, filtered by machine, project, status and dates.
function AllLogs({ version, onChanged }: { version: number; onChanged: () => void }) {
  const [equipment, setEquipment] = useState("all");
  const [project, setProject] = useState("all");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [mine, setMine] = useState(false);
  const [page, setPage] = useState(1);
  const machines = useLookup(() => plantAPI.equipmentOptions(), true);
  const projects = useLookup(() => plantAPI.projects(), true);
  const params = { equipment, project, status, from, to, mine: mine || undefined, page };
  const { data } = useLoad(
    () => plantAPI.listLogs(params),
    `${JSON.stringify(params)}:${version}`,
    "Could not load daily logs",
    emptyPage<EquipmentLog>()
  );
  const { actions, dialogs } = useLogActions(onChanged);

  const filterBy = <T,>(setter: (value: T) => void) => (value: T) => {
    setter(value);
    setPage(1);
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-end gap-2">
          <Select value={equipment} onValueChange={filterBy(setEquipment)}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All machines</SelectItem>
              {(machines || []).map(m => <SelectItem key={m._id} value={m._id}>{m.code} · {m.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={project} onValueChange={filterBy(setProject)}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All projects</SelectItem>
              {(projects || []).map(p => <SelectItem key={p._id} value={p._id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={filterBy(setStatus)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any status</SelectItem>
              <SelectItem value="submitted">Submitted</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
          <div className="space-y-1">
            <Label htmlFor="logs-from" className="text-xs text-muted-foreground">From</Label>
            <Input id="logs-from" type="date" className="w-40" value={from} onChange={e => filterBy(setFrom)(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="logs-to" className="text-xs text-muted-foreground">To</Label>
            <Input id="logs-to" type="date" className="w-40" value={to} min={from || undefined} onChange={e => filterBy(setTo)(e.target.value)} />
          </div>
          <label className="flex h-9 items-center gap-2 text-sm">
            <Switch checked={mine} onCheckedChange={filterBy(setMine)} /> Entered by me
          </label>
        </div>
      </CardHeader>
      <CardContent>
        {!data ? <Loading /> : data.items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No daily logs match these filters.</p>
        ) : (
          <>
            <LogTable logs={data.items} actions={actions} />
            <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={setPage} />
          </>
        )}
      </CardContent>
      {dialogs}
    </Card>
  );
}

export default function DailyLogsPage() {
  const { canLog, canApprove } = usePlantPermissions();
  const [version, setVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const changed = () => setVersion(v => v + 1);

  return (
    <Tabs defaultValue={canApprove ? "queue" : "all"} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TabsList>
          {canApprove && <TabsTrigger value="queue">Approval queue</TabsTrigger>}
          <TabsTrigger value="all">All logs</TabsTrigger>
        </TabsList>
        {canLog && (
          <Button onClick={() => setAdding(true)} className="gap-2">
            <Plus className="h-4 w-4" /> New daily log
          </Button>
        )}
      </div>
      {canApprove && (
        <TabsContent value="queue">
          <ApprovalQueue version={version} onChanged={changed} />
        </TabsContent>
      )}
      <TabsContent value="all">
        <AllLogs version={version} onChanged={changed} />
      </TabsContent>
      <LogFormDialog open={adding} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); changed(); }} />
    </Tabs>
  );
}
