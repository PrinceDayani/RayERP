"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { ChevronDown, ChevronRight, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import {
  supplyAPI, supplyError, type BoqItemOption, type MaterialNorm, type ProjectRef, type Reconciliation
} from "@/lib/api/supplyAPI";
import { formatINR, formatQty } from "@/components/supply/format";
import { ProjectPicker } from "@/components/supply/pickers";
import { ReasonDialog } from "@/components/supply/ReasonDialog";
import { ToneBadge } from "@/components/supply/StatusBadge";
import { NormDialog } from "@/components/supply/NormDialog";
import { useSupplyPermissions } from "@/components/supply/useSupplyPermissions";

/** Over-issue beyond this share of the expected quantity is flagged. */
const TOLERANCE_PCT = 5;

const varianceTone = (pct: number | null) =>
  pct === null ? "muted" : pct > TOLERANCE_PCT ? "danger" : pct < -TOLERANCE_PCT ? "warning" : "success";

function ReconciliationTable({ data }: { data: Reconciliation }) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (!data.rows.length) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Nothing issued to this project and no norms set.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8" />
            <TableHead>Material</TableHead>
            <TableHead className="text-right">Issued (net)</TableHead>
            <TableHead className="text-right">Issued value</TableHead>
            <TableHead className="text-right">Expected (executed)</TableHead>
            <TableHead className="text-right">For full BOQ</TableHead>
            <TableHead className="text-right">Variance</TableHead>
            <TableHead className="text-right">Variance %</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.rows.map(row => {
            const unit = row.item?.unit ?? "";
            const open = expanded === row.itemId;
            return (
              <Fragment key={row.itemId}>
                <TableRow className={cn(row.sources.length && "cursor-pointer")} onClick={() => row.sources.length && setExpanded(open ? null : row.itemId)}>
                  <TableCell>{row.sources.length ? (open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />) : null}</TableCell>
                  <TableCell>
                    <div className="font-medium">{row.item?.code ?? "Unknown item"}</div>
                    <div className="text-xs text-muted-foreground">{row.item?.name}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatQty(row.issuedQty)} {unit}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{formatINR(row.issuedValue)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{row.expectedQty === null ? <span className="text-muted-foreground">No norm</span> : `${formatQty(row.expectedQty)} ${unit}`}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">{row.plannedQty === null ? "—" : `${formatQty(row.plannedQty)} ${unit}`}</TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {row.varianceQty === null ? "—" : `${row.varianceQty > 0 ? "+" : ""}${formatQty(row.varianceQty)} ${unit}`}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.variancePct === null ? "—" : (
                      <ToneBadge tone={varianceTone(row.variancePct)}>{row.variancePct > 0 ? "+" : ""}{row.variancePct}%</ToneBadge>
                    )}
                  </TableCell>
                </TableRow>
                {open && (
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableCell />
                    <TableCell colSpan={7}>
                      <ul className="space-y-1 text-sm">
                        {row.sources.map(source => (
                          <li key={source.boqItemId} className="flex flex-wrap gap-x-3">
                            <span className="font-medium">{source.itemCode}</span>
                            <span className="max-w-[360px] truncate">{source.description}</span>
                            <span className="tabular-nums text-muted-foreground">
                              {formatQty(source.executedQty)} {source.unit} executed × {formatQty(source.qtyPerUnit)} = {formatQty(source.expectedQty)} {unit}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function NormsSection({ project, onChanged }: { project: ProjectRef; onChanged: () => void }) {
  const permissions = useSupplyPermissions();
  const [boqItems, setBoqItems] = useState<BoqItemOption[] | null>(null);
  const [norms, setNorms] = useState<MaterialNorm[]>([]);
  const [search, setSearch] = useState("");
  const [onlyWithNorms, setOnlyWithNorms] = useState(false);
  const [editing, setEditing] = useState<BoqItemOption | null>(null);
  const [deleting, setDeleting] = useState<MaterialNorm | null>(null);

  const load = useCallback(async () => {
    try {
      const [items, saved] = await Promise.all([supplyAPI.boqItems(project._id), supplyAPI.listNorms(project._id)]);
      setBoqItems(items);
      setNorms(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not load BOQ items and norms"));
      setBoqItems([]);
    }
  }, [project]);

  useEffect(() => { load(); }, [load]);

  const normFor = useMemo(() => new Map(norms.map(n => [n.boqItem, n])), [norms]);
  const shown = (boqItems ?? []).filter(item => {
    if (onlyWithNorms && !normFor.has(item.boqItemId)) return false;
    const q = search.trim().toLowerCase();
    return !q || item.itemCode?.toLowerCase().includes(q) || item.description?.toLowerCase().includes(q);
  });
  const multipleVersions = new Set((boqItems ?? []).map(b => b.boqVersion)).size > 1;

  const remove = async () => {
    if (!deleting) return;
    try {
      await supplyAPI.deleteNorm(deleting._id);
      toast.success("Norm deleted");
      setDeleting(null);
      load();
      onChanged();
    } catch (error) {
      toast.error(supplyError(error, "Could not delete the norm"));
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Material norms by BOQ item</CardTitle>
        <CardDescription>
          Expected consumption = executed BOQ quantity × the norm. Executed quantities come from the project&apos;s BOQ.
          {multipleVersions && " The project has several BOQ versions; set norms on the version whose progress is updated."}
        </CardDescription>
        <div className="flex flex-wrap items-center gap-2 pt-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="BOQ code or description" value={search} onChange={e => setSearch(e.target.value)} aria-label="Search BOQ items" />
          </div>
          <Button variant={onlyWithNorms ? "default" : "outline"} size="sm" onClick={() => setOnlyWithNorms(v => !v)}>
            {onlyWithNorms ? "Showing items with norms" : "Show only items with norms"}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {!boqItems ? (
          <Skeleton className="h-48 w-full" />
        ) : boqItems.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">This project has no BOQ yet.</p>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No BOQ items match.</p>
        ) : (
          <div className="max-h-[520px] overflow-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>BOQ item</TableHead>
                  {multipleVersions && <TableHead>Version</TableHead>}
                  <TableHead className="text-right">Executed / planned</TableHead>
                  <TableHead>Norm per unit</TableHead>
                  <TableHead className="w-[90px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map(item => {
                  const norm = normFor.get(item.boqItemId);
                  return (
                    <TableRow key={item.boqItemId}>
                      <TableCell className="min-w-[240px]">
                        <div className="font-medium">{item.itemCode}</div>
                        <div className="max-w-[420px] truncate text-xs text-muted-foreground" title={item.description}>{item.description}</div>
                      </TableCell>
                      {multipleVersions && <TableCell className="whitespace-nowrap">v{item.boqVersion} · {item.boqStatus}</TableCell>}
                      <TableCell className="whitespace-nowrap text-right tabular-nums">
                        {formatQty(item.executedQty)} / {formatQty(item.plannedQty)} {item.unit}
                      </TableCell>
                      <TableCell>
                        {norm ? (
                          <ul className="space-y-0.5 text-sm">
                            {norm.components.map(c => (
                              <li key={c.item._id}>
                                {c.item.code} <span className="tabular-nums text-muted-foreground">{formatQty(c.qtyPerUnit)} {c.item.unit}</span>
                              </li>
                            ))}
                          </ul>
                        ) : <span className="text-sm text-muted-foreground">—</span>}
                      </TableCell>
                      <TableCell>
                        {permissions.manageInventory && (
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="icon" aria-label={norm ? "Edit norm" : "Add norm"} onClick={() => setEditing(item)}>
                              {norm ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                            </Button>
                            {norm && (
                              <Button variant="ghost" size="icon" aria-label="Delete norm" onClick={() => setDeleting(norm)}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <NormDialog
        open={!!editing}
        project={project._id}
        boqItem={editing}
        norm={editing ? normFor.get(editing.boqItemId) ?? null : null}
        onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); load(); onChanged(); }}
      />
      <ReasonDialog
        open={!!deleting}
        title="Delete this norm?"
        description="The BOQ item will no longer contribute expected consumption."
        confirmLabel="Delete"
        ask="none"
        destructive
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      />
    </Card>
  );
}

export default function ReconciliationPage() {
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [data, setData] = useState<Reconciliation | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!project) { setData(null); return; }
    setLoading(true);
    try {
      setData(await supplyAPI.reconciliation(project._id));
    } catch (error) {
      toast.error(supplyError(error, "Could not build the reconciliation"));
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [project]);

  useEffect(() => { load(); }, [load]);

  const totals = data?.rows.reduce((acc, r) => ({ issued: acc.issued + r.issuedValue, flagged: acc.flagged + (varianceTone(r.variancePct) === "danger" ? 1 : 0) }), { issued: 0, flagged: 0 });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Material reconciliation</CardTitle>
          <CardDescription>
            Net material issued to a project (issues less site returns) against what the executed BOQ quantities should have consumed.
            Over-issue beyond {TOLERANCE_PCT}% is flagged red; under-issue amber.
          </CardDescription>
          <div className="pt-3">
            <ProjectPicker value={project} onChange={setProject} className="max-w-md" />
          </div>
        </CardHeader>
        <CardContent>
          {!project ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Choose a project to reconcile.</p>
          ) : loading && !data ? (
            <Skeleton className="h-64 w-full" />
          ) : data ? (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-4 text-sm">
                <span>Issued value <span className="font-semibold tabular-nums">{formatINR(totals?.issued)}</span></span>
                <span>Norms set <span className="font-semibold tabular-nums">{data.normCount}</span></span>
                <span className={cn(totals && totals.flagged > 0 && "text-red-600 dark:text-red-400")}>
                  Over-issued materials <span className="font-semibold tabular-nums">{totals?.flagged ?? 0}</span>
                </span>
              </div>
              {data.normCount === 0 && (
                <p className="text-sm text-muted-foreground">No material norms yet for this project, so there is no expected consumption to compare. Add norms below.</p>
              )}
              <ReconciliationTable data={data} />
            </div>
          ) : null}
        </CardContent>
      </Card>
      {project && <NormsSection key={project._id} project={project} onChanged={load} />}
    </div>
  );
}
