"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import toast from "react-hot-toast";
import { Plus, Search } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { usePermissions } from "@/hooks/usePermissions";
import { Pager, Pill, useDebounced } from "@/components/quality/common";
import { SearchPicker } from "@/components/quality/SearchPicker";
import { searchQualityProjects } from "@/components/quality/pickers";
import { TestResultBadge } from "@/components/quality/QualityBadges";
import { TestFormDialog } from "@/components/quality/TestFormDialog";
import {
  TEST_KIND_LABELS, TEST_RESULT_LABELS, errorMessage, formatDay, qualityAPI, todayInput, dayInput,
  type MaterialTest, type Pagination, type PickerOption, type TestKind, type TestResult
} from "@/lib/api/qualityAPI";

const PAGE_SIZE = 25;
type Due = "today" | "overdue" | "upcoming";
const DUE_LABELS: Record<Due, string> = { today: "Due today", overdue: "Overdue", upcoming: "Due in 7 days" };

const readDue = (value: string | null): Due | "all" => (value === "today" || value === "overdue" || value === "upcoming" ? value : "all");
const readResult = (value: string | null): TestResult | "all" => (value === "pending" || value === "pass" || value === "fail" ? value : "all");

/** The earliest line still awaiting readings, with how it stands against today. */
function NextDue({ test }: { test: MaterialTest }) {
  const next = test.rows.filter(r => r.dueDate && !r.testedOn).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0];
  if (!next) return <span className="text-muted-foreground">—</span>;
  const due = dayInput(next.dueDate);
  const today = todayInput();
  return (
    <div className="flex items-center gap-1.5 whitespace-nowrap">
      <span>{next.label} · {formatDay(next.dueDate)}</span>
      {due < today && <Pill tone="red">Overdue</Pill>}
      {due === today && <Pill tone="amber">Today</Pill>}
    </div>
  );
}

function TestList() {
  const router = useRouter();
  const params = useSearchParams();
  const { hasPermission } = usePermissions();
  const canInspect = hasPermission("quality.inspect");

  const [project, setProject] = useState<PickerOption | null>(null);
  const [kind, setKind] = useState<TestKind | "all">("all");
  const [result, setResult] = useState<TestResult | "all">(readResult(params.get("result")));
  const [due, setDue] = useState<Due | "all">(readDue(params.get("due")));
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim());
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<MaterialTest[] | null>(null);
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => { setPage(1); }, [project, kind, result, due, q]);

  const load = useCallback(async () => {
    try {
      const found = await qualityAPI.tests({ project: project?.id, kind, result, due, q, page, limit: PAGE_SIZE });
      setRows(found.rows);
      setPagination(found.pagination);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load material tests"));
      setRows([]);
      setPagination(null);
    }
  }, [project, kind, result, due, q, page]);

  useEffect(() => { load(); }, [load]);

  const filtered = !!project || kind !== "all" || result !== "all" || due !== "all" || !!q;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Material tests</CardTitle>
            <CardDescription>Cube, slump, compaction, tensile, gradation and bitumen tests with lab reports.</CardDescription>
          </div>
          {canInspect && (
            <Button size="sm" className="gap-1.5" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> Record test
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2 pt-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Test number, sample, title or lab" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search tests" />
          </div>
          <SearchPicker className="w-[240px]" value={project} onChange={setProject} search={searchQualityProjects} placeholder="All projects" />
          <Select value={kind} onValueChange={v => setKind(v as TestKind | "all")}>
            <SelectTrigger className="w-[200px]" aria-label="Kind"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All kinds</SelectItem>
              {(Object.keys(TEST_KIND_LABELS) as TestKind[]).map(k => <SelectItem key={k} value={k}>{TEST_KIND_LABELS[k]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={result} onValueChange={v => setResult(v as TestResult | "all")}>
            <SelectTrigger className="w-[140px]" aria-label="Result"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any result</SelectItem>
              {(Object.keys(TEST_RESULT_LABELS) as TestResult[]).map(r => <SelectItem key={r} value={r}>{TEST_RESULT_LABELS[r]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={due} onValueChange={v => setDue(v as Due | "all")}>
            <SelectTrigger className="w-[150px]" aria-label="Due"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Any due date</SelectItem>
              {(Object.keys(DUE_LABELS) as Due[]).map(d => <SelectItem key={d} value={d}>{DUE_LABELS[d]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {!rows ? (
          <Skeleton className="h-64 w-full" />
        ) : rows.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered ? "Nothing matches these filters." : "No material tests recorded yet."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Test</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Sample</TableHead>
                  <TableHead>Project</TableHead>
                  <TableHead>Next due</TableHead>
                  <TableHead>Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(row => (
                  <TableRow key={row._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/quality/tests/${row._id}`)}>
                    <TableCell className="whitespace-nowrap font-medium">{row.testNumber}</TableCell>
                    <TableCell className="max-w-[220px] truncate">{row.title}</TableCell>
                    <TableCell className="whitespace-nowrap">{TEST_KIND_LABELS[row.kind]}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.sampleId}</TableCell>
                    <TableCell className="max-w-[180px] truncate">{row.project?.name}</TableCell>
                    <TableCell><NextDue test={row} /></TableCell>
                    <TableCell><TestResultBadge result={row.result} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <Pager pagination={pagination} page={page} onPage={setPage} noun="test" />
      </CardContent>
      <TestFormDialog
        open={adding}
        onClose={() => setAdding(false)}
        onSaved={saved => { setAdding(false); router.push(`/dashboard/quality/tests/${saved._id}`); }}
      />
    </Card>
  );
}

export default function TestListPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <TestList />
    </Suspense>
  );
}
