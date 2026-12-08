"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useDebounce } from "@/hooks/useDebounce";
import { EQUIPMENT_CATEGORIES, plantAPI, type Equipment, type EquipmentStatus } from "@/lib/api/plantAPI";
import { EquipmentFormDialog } from "@/components/plant/EquipmentFormDialog";
import { emptyPage, useLoad } from "@/components/plant/useLookup";
import { Pager } from "@/components/plant/Pager";
import { DueBadge, EquipmentStatusBadge } from "@/components/plant/StatusBadge";
import { CATEGORY_LABELS, DOCUMENT_LABELS, RATE_LABELS, STATUS_LABELS, daysUntil, formatDay, formatINR } from "@/components/plant/format";
import { usePlantPermissions } from "@/components/plant/usePlantPermissions";

const DOCUMENT_WARNING_DAYS = 30;

// The document closest to expiry, if it has expired or expires within the warning window.
const nearestExpiry = (equipment: Equipment) => {
  const soonest = [...(equipment.documents || [])].sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))[0];
  if (!soonest) return null;
  const daysLeft = daysUntil(soonest.expiresOn);
  return daysLeft <= DOCUMENT_WARNING_DAYS ? { ...soonest, daysLeft } : null;
};

export default function EquipmentRegisterPage() {
  const router = useRouter();
  const { canManage } = usePlantPermissions();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [status, setStatus] = useState("all");
  const [ownership, setOwnership] = useState("all");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const term = useDebounce(search.trim(), 400);

  const params = { page, search: term, category, status, ownership };
  const { data } = useLoad(() => plantAPI.listEquipment(params), JSON.stringify(params), "Could not load the equipment register", emptyPage<Equipment>());

  // A filter change starts again from the first page
  const filterBy = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setPage(1);
  };

  const filtered = !!term || category !== "all" || status !== "all" || ownership !== "all";

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 pb-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-wrap gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input className="pl-8" placeholder="Code, name, registration…" value={search} onChange={e => filterBy(setSearch)(e.target.value)} />
          </div>
          <Select value={category} onValueChange={filterBy(setCategory)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {EQUIPMENT_CATEGORIES.map(c => <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={status} onValueChange={filterBy(setStatus)}>
            <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {(Object.keys(STATUS_LABELS) as EquipmentStatus[]).map(s => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={ownership} onValueChange={filterBy(setOwnership)}>
            <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Owned and hired</SelectItem>
              <SelectItem value="owned">Owned</SelectItem>
              <SelectItem value="hired">Hired</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {canManage && (
          <Button onClick={() => setCreating(true)} className="gap-2">
            <Plus className="h-4 w-4" /> Register equipment
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {!data ? (
          <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : data.items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {filtered ? "No equipment matches these filters." : "No equipment registered yet."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Machine</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Ownership</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Current deployment</TableHead>
                    <TableHead>Documents</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map(e => {
                    const vendor = typeof e.hire?.vendor === "object" ? e.hire?.vendor : null;
                    const expiry = nearestExpiry(e);
                    return (
                      <TableRow key={e._id} className="cursor-pointer" onClick={() => router.push(`/dashboard/plant/equipment/${e._id}`)}>
                        <TableCell className="whitespace-nowrap font-medium">
                          <Link href={`/dashboard/plant/equipment/${e._id}`} className="hover:underline" onClick={ev => ev.stopPropagation()}>
                            {e.code}
                          </Link>
                        </TableCell>
                        <TableCell>
                          <span className="font-medium">{e.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {[e.make, e.machineModel, e.registrationNumber].filter(Boolean).join(" · ") || "—"}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{CATEGORY_LABELS[e.category]}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {e.ownership === "hired" ? (
                            <>
                              Hired{vendor ? ` · ${vendor.name}` : ""}
                              {e.hire?.rateBasis && (
                                <span className="block text-xs text-muted-foreground">
                                  {formatINR(e.hire.rate)} {RATE_LABELS[e.hire.rateBasis]}
                                </span>
                              )}
                            </>
                          ) : "Owned"}
                        </TableCell>
                        <TableCell><EquipmentStatusBadge status={e.status} /></TableCell>
                        <TableCell className="text-sm">
                          {e.currentDeployment?.project ? (
                            <>
                              {e.currentDeployment.project.name}
                              <span className="block text-xs text-muted-foreground">
                                {e.currentDeployment.site ? `${e.currentDeployment.site} · ` : ""}since {formatDay(e.currentDeployment.fromDate)}
                              </span>
                            </>
                          ) : "—"}
                        </TableCell>
                        <TableCell>
                          {expiry ? (
                            <div className="space-y-1">
                              <DueBadge daysLeft={expiry.daysLeft} warnWithin={DOCUMENT_WARNING_DAYS} />
                              <span className="block text-xs text-muted-foreground">{DOCUMENT_LABELS[expiry.type]}</span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">{e.documents?.length ? "In date" : "None recorded"}</span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <Pager page={data.pagination.page} pages={data.pagination.pages} total={data.pagination.total} onPage={setPage} />
          </>
        )}
      </CardContent>

      <EquipmentFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={saved => {
          setCreating(false);
          router.push(`/dashboard/plant/equipment/${saved._id}`);
        }}
      />
    </Card>
  );
}
