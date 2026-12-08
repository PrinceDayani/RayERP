import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { STATUS_LABELS } from "./format";
import type { EquipmentStatus } from "@/lib/api/plantAPI";

const TONES = {
  green: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300",
  blue: "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300",
  amber: "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-300",
  red: "border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300",
  grey: "border-border bg-muted text-muted-foreground",
} as const;

export type Tone = keyof typeof TONES;

export function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap font-medium", TONES[tone], className)}>
      {children}
    </Badge>
  );
}

const EQUIPMENT_TONES: Record<EquipmentStatus, Tone> = {
  available: "green",
  deployed: "blue",
  "under-maintenance": "amber",
  breakdown: "red",
  disposed: "grey",
};

export function EquipmentStatusBadge({ status }: { status: EquipmentStatus }) {
  return <ToneBadge tone={EQUIPMENT_TONES[status]}>{STATUS_LABELS[status]}</ToneBadge>;
}

const STATE_TONES: Record<string, Tone> = {
  submitted: "amber",
  approved: "green",
  rejected: "red",
  draft: "amber",
  posted: "green",
  cancelled: "grey",
  open: "red",
  resolved: "green",
  active: "blue",
  released: "grey",
};

export function StateBadge({ state }: { state: string }) {
  return <ToneBadge tone={STATE_TONES[state] || "grey"}>{state.charAt(0).toUpperCase() + state.slice(1)}</ToneBadge>;
}

/** Days left before a due date: red when past, amber within the warning window. */
export function DueBadge({ daysLeft, warnWithin = 30 }: { daysLeft: number; warnWithin?: number }) {
  if (daysLeft < 0) return <ToneBadge tone="red">{`${-daysLeft} day(s) overdue`}</ToneBadge>;
  if (daysLeft === 0) return <ToneBadge tone="red">Due today</ToneBadge>;
  return <ToneBadge tone={daysLeft <= warnWithin ? "amber" : "green"}>{`${daysLeft} day(s) left`}</ToneBadge>;
}
