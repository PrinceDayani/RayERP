"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { usePermissions } from "@/hooks/usePermissions";
import { Pill } from "@/components/quality/common";
import { parseReadings } from "@/components/quality/TestFormDialog";
import { TEST_KIND_LABELS, errorMessage, qualityAPI, type TestKind, type TestType, type TestTypeInput } from "@/lib/api/qualityAPI";

type Draft = { name: string; kind: TestKind; unit: string; specMin: string; specMax: string; ages: string; standard: string; active: boolean };

const draftFrom = (t?: TestType | null): Draft => ({
  name: t?.name ?? "",
  kind: t?.kind ?? "concrete_cube",
  unit: t?.unit ?? "",
  specMin: t?.specMin !== undefined && t?.specMin !== null ? String(t.specMin) : "",
  specMax: t?.specMax !== undefined && t?.specMax !== null ? String(t.specMax) : "",
  ages: t?.ageDays?.length ? t.ageDays.join(", ") : t ? "" : "7, 28",
  standard: t?.standard ?? "",
  active: t?.active ?? true,
});

const spec = (t: TestType) =>
  [t.specMin !== undefined && t.specMin !== null ? `≥ ${t.specMin}` : "", t.specMax !== undefined && t.specMax !== null ? `≤ ${t.specMax}` : ""]
    .filter(Boolean)
    .join(", ") || "—";

export default function TestTypesPage() {
  const { hasPermission } = usePermissions();
  const canManage = hasPermission("quality.manage");

  const [types, setTypes] = useState<TestType[] | null>(null);
  const [editing, setEditing] = useState<TestType | null | undefined>(undefined);
  const [draft, setDraft] = useState<Draft>(draftFrom());
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setTypes(await qualityAPI.testTypes(canManage));
    } catch (error) {
      toast.error(errorMessage(error, "Could not load test types"));
      setTypes([]);
    }
  }, [canManage]);

  useEffect(() => { load(); }, [load]);

  const open = (type: TestType | null) => {
    setDraft(draftFrom(type));
    setEditing(type);
  };

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft(prev => ({ ...prev, [key]: value }));

  const save = async () => {
    const ages = draft.kind === "concrete_cube" && draft.ages.trim() ? parseReadings(draft.ages) : [];
    if (ages === null) {
      toast.error("Cube ages must be whole numbers of days, e.g. 7, 28");
      return;
    }
    const input: TestTypeInput = {
      name: draft.name,
      kind: draft.kind,
      unit: draft.unit,
      specMin: draft.specMin === "" ? null : draft.specMin,
      specMax: draft.specMax === "" ? null : draft.specMax,
      ageDays: ages,
      standard: draft.standard,
      active: draft.active,
    };
    setSaving(true);
    try {
      if (editing) await qualityAPI.updateTestType(editing._id, input);
      else await qualityAPI.createTestType(input);
      toast.success(editing ? "Test type updated" : "Test type added");
      setEditing(undefined);
      load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the test type"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Test types</CardTitle>
            <CardDescription>The company&apos;s tests with their default specification; they prefill new material tests.</CardDescription>
          </div>
          {canManage && (
            <Button size="sm" className="gap-1.5" onClick={() => open(null)}>
              <Plus className="h-4 w-4" /> Add test type
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {!types ? (
          <Skeleton className="h-48 w-full" />
        ) : types.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">No test types defined yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead>Specification</TableHead>
                  <TableHead>Cube ages</TableHead>
                  <TableHead>Standard</TableHead>
                  <TableHead>Status</TableHead>
                  {canManage && <TableHead />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {types.map(t => (
                  <TableRow key={t._id}>
                    <TableCell className="font-medium">{t.name}</TableCell>
                    <TableCell>{TEST_KIND_LABELS[t.kind]}</TableCell>
                    <TableCell className="whitespace-nowrap">{spec(t)} {t.unit}</TableCell>
                    <TableCell>{t.kind === "concrete_cube" && t.ageDays.length ? `${t.ageDays.join(", ")} days` : "—"}</TableCell>
                    <TableCell>{t.standard || "—"}</TableCell>
                    <TableCell>{t.active ? <Pill tone="green">Active</Pill> : <Pill tone="gray">Inactive</Pill>}</TableCell>
                    {canManage && (
                      <TableCell className="text-right">
                        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => open(t)}>
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>

      <Dialog open={editing !== undefined} onOpenChange={next => { if (!next) setEditing(undefined); }}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${editing.name}` : "Add test type"}</DialogTitle>
            <DialogDescription>Defaults only; each test can still set its own specification.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="tt-name">Name *</Label>
              <Input id="tt-name" value={draft.name} maxLength={120} placeholder="e.g. M25 cube strength" onChange={e => set("name", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Kind *</Label>
              <Select value={draft.kind} onValueChange={v => set("kind", v as TestKind)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(TEST_KIND_LABELS) as TestKind[]).map(k => <SelectItem key={k} value={k}>{TEST_KIND_LABELS[k]}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tt-unit">Unit *</Label>
              <Input id="tt-unit" value={draft.unit} maxLength={30} onChange={e => set("unit", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tt-min">Specified min</Label>
              <Input id="tt-min" type="number" step="any" value={draft.specMin} onChange={e => set("specMin", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tt-max">Specified max</Label>
              <Input id="tt-max" type="number" step="any" value={draft.specMax} onChange={e => set("specMax", e.target.value)} />
            </div>
            {draft.kind === "concrete_cube" && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="tt-ages">Cube ages (days)</Label>
                <Input id="tt-ages" value={draft.ages} placeholder="7, 28" onChange={e => set("ages", e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="tt-standard">Standard</Label>
              <Input id="tt-standard" value={draft.standard} maxLength={120} placeholder="e.g. IS 516" onChange={e => set("standard", e.target.value)} />
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <Switch id="tt-active" checked={draft.active} onCheckedChange={v => set("active", v)} />
              <Label htmlFor="tt-active">Active (offered for new tests)</Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(undefined)}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
