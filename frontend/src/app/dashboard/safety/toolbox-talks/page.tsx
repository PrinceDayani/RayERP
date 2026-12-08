"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Camera, Plus, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pager, useDebounced } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { ToolboxTalkFormDialog } from "@/components/safety/ToolboxTalkFormDialog";
import { searchProjects } from "@/components/safety/pickers";
import { usePermissions } from "@/hooks/usePermissions";
import { errorMessage, formatDay, type Pagination, type PickerOption } from "@/lib/api/qualityAPI";
import { safetyAPI, type ToolboxTalk } from "@/lib/api/safetyAPI";

const PAGE_SIZE = 25;

export default function ToolboxTalksPage() {
  const router = useRouter();
  const { hasPermission } = usePermissions();
  const canRecord = hasPermission("safety.report");

  const [project, setProject] = useState<PickerOption | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<ToolboxTalk[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      const result = await safetyAPI.toolboxTalks({ project: project?.id, from, to, q, page, limit: PAGE_SIZE });
      setRows(result.rows);
      setPagination(result.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load toolbox talks"));
      setRows([]);
      setPagination(null);
    }
  }, [project?.id, from, to, q, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [q, from, to]);

  const filtered = !!project || !!from || !!to || !!q;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Toolbox talks</CardTitle>
            <CardDescription>Daily safety briefings on site, with who attended.</CardDescription>
          </div>
          {canRecord && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Record talk
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Number, topic or location" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search toolbox talks" />
          </div>
          <SearchPicker className="w-[240px]" value={project} onChange={v => { setProject(v); setPage(1); }} search={searchProjects} placeholder="All projects" />
          <div className="space-y-1">
            <Label htmlFor="tb-from" className="text-xs">From</Label>
            <Input id="tb-from" type="date" className="w-[150px]" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="tb-to" className="text-xs">To</Label>
            <Input id="tb-to" type="date" className="w-[150px]" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} />
          </div>
          {filtered && (
            <Button variant="ghost" onClick={() => { setProject(null); setFrom(""); setTo(""); setSearch(""); setPage(1); }}>Clear</Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">{filtered ? "Nothing matches these filters." : "No toolbox talks recorded yet."}</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Number</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Topic</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Conducted by</TableHead>
                  <TableHead className="text-right">Attendees</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/safety/toolbox-talks/${row._id}`)}>
                    <TableCell className="whitespace-nowrap font-medium">{row.tbtNumber}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDay(row.date)}</TableCell>
                    <TableCell className="max-w-[280px]">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate">{row.topic}</span>
                        {row.photos?.length > 0 && <Camera className="h-3 w-3 shrink-0 text-muted-foreground" aria-label="Has photos" />}
                      </div>
                      {row.location && <div className="truncate text-xs text-muted-foreground">{row.location}</div>}
                    </TableCell>
                    <TableCell className="max-w-[180px] truncate">{row.project?.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.conductedBy?.name}</TableCell>
                    <TableCell className="text-right tabular-nums">{row.attendeeCount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="toolbox talk" />
      </CardContent>

      <ToolboxTalkFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={talk => { setAdding(false); router.push(`/dashboard/safety/toolbox-talks/${talk._id}`); }}
      />
    </Card>
  );
}
