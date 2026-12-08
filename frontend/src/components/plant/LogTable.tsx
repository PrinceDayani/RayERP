"use client";

import { Check, Pencil, RotateCcw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/contexts/AuthContext";
import type { EquipmentLog } from "@/lib/api/plantAPI";
import { formatDay, formatINR, formatNumber, logOperator, meterUnit } from "./format";
import { StateBadge } from "./StatusBadge";
import { usePlantPermissions } from "./usePlantPermissions";

export interface LogActions {
  onEdit?: (log: EquipmentLog) => void;
  onDelete?: (log: EquipmentLog) => void;
  onApprove?: (log: EquipmentLog) => void;
  onReject?: (log: EquipmentLog) => void;
  onReopen?: (log: EquipmentLog) => void;
}

export function LogTable({
  logs, actions, selected, onSelect, hideMachine,
}: {
  logs: EquipmentLog[];
  actions: LogActions;
  selected?: Set<string>;
  onSelect?: (ids: Set<string>) => void;
  hideMachine?: boolean;
}) {
  const { user } = useAuth();
  const { canManage, canApprove } = usePlantPermissions();
  const selectable = !!selected && !!onSelect;
  const selectableIds = logs.filter(l => l.status === "submitted").map(l => l._id);
  const allSelected = selectable && selectableIds.length > 0 && selectableIds.every(id => selected!.has(id));

  const toggle = (id: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(id);
    else next.delete(id);
    onSelect!(next);
  };

  return (
    <div className="overflow-x-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            {selectable && (
              <TableHead className="w-8">
                <Checkbox checked={allSelected} aria-label="Select all"
                  onCheckedChange={v => onSelect!(v ? new Set(selectableIds) : new Set())} />
              </TableHead>
            )}
            <TableHead>Date</TableHead>
            {!hideMachine && <TableHead>Machine</TableHead>}
            <TableHead>Project</TableHead>
            <TableHead className="text-right">Meter</TableHead>
            <TableHead className="text-right">Working</TableHead>
            <TableHead className="text-right">Idle</TableHead>
            <TableHead className="text-right">Breakdown</TableHead>
            <TableHead className="text-right">Fuel</TableHead>
            <TableHead>Operator</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {logs.map(log => {
            const own = log.createdBy?._id === user?._id;
            const editable = log.status !== "approved" && (own || canManage);
            const unit = meterUnit(log.meterUnit);
            return (
              <TableRow key={log._id}>
                {selectable && (
                  <TableCell>
                    {log.status === "submitted" && (
                      <Checkbox checked={selected!.has(log._id)} aria-label={`Select log ${log.date}`}
                        onCheckedChange={v => toggle(log._id, !!v)} />
                    )}
                  </TableCell>
                )}
                <TableCell className="whitespace-nowrap">{formatDay(log.date)}</TableCell>
                {!hideMachine && (
                  <TableCell className="whitespace-nowrap">
                    <span className="font-medium">{log.equipment?.code}</span>
                    <span className="block text-xs text-muted-foreground">{log.equipment?.name}</span>
                  </TableCell>
                )}
                <TableCell className="max-w-[180px] truncate">{log.project?.name}</TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums text-xs text-muted-foreground">
                  {formatNumber(log.meterStart)}–{formatNumber(log.meterEnd)} {unit}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(log.workingHours)} h</TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(log.idleHours)} h</TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(log.breakdownHours)} h</TableCell>
                <TableCell className="whitespace-nowrap text-right tabular-nums">
                  {log.fuelLitres ? `${formatNumber(log.fuelLitres)} L` : "—"}
                  {log.fuelCost ? <span className="block text-xs text-muted-foreground">{formatINR(log.fuelCost)}</span> : null}
                </TableCell>
                <TableCell className="max-w-[160px] truncate text-sm">{logOperator(log)}</TableCell>
                <TableCell>
                  <StateBadge state={log.status} />
                  {log.status === "rejected" && log.rejectionReason && (
                    <span className="mt-1 block max-w-[180px] truncate text-xs text-muted-foreground" title={log.rejectionReason}>{log.rejectionReason}</span>
                  )}
                  {log.hireBill && <span className="mt-1 block text-xs text-muted-foreground">Billed</span>}
                </TableCell>
                <TableCell className="whitespace-nowrap text-right">
                  {canApprove && log.status === "submitted" && !own && actions.onApprove && (
                    <Button variant="ghost" size="icon" aria-label="Approve" onClick={() => actions.onApprove!(log)}>
                      <Check className="h-4 w-4 text-emerald-600" />
                    </Button>
                  )}
                  {canApprove && log.status === "submitted" && actions.onReject && (
                    <Button variant="ghost" size="icon" aria-label="Reject" onClick={() => actions.onReject!(log)}>
                      <X className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                  {canApprove && log.status === "approved" && !log.hireBill && actions.onReopen && (
                    <Button variant="ghost" size="icon" aria-label="Reopen" title="Send back for correction" onClick={() => actions.onReopen!(log)}>
                      <RotateCcw className="h-4 w-4" />
                    </Button>
                  )}
                  {editable && actions.onEdit && (
                    <Button variant="ghost" size="icon" aria-label="Edit" onClick={() => actions.onEdit!(log)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  )}
                  {editable && actions.onDelete && (
                    <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => actions.onDelete!(log)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
