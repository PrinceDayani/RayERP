"use client";

import { cn } from "@/lib/utils";
import { STATUS_LABELS, type InstrumentStatus } from "@/lib/api/complianceAPI";

const STATUS_TONES: Record<InstrumentStatus, string> = {
  active: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  extended: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  released: "border-border bg-muted text-muted-foreground",
  invoked: "border-destructive/30 bg-destructive/10 text-destructive",
  expired: "border-destructive/30 bg-destructive/10 text-destructive",
};

const pill = "inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium";

export function StatusBadge({ status }: { status: InstrumentStatus }) {
  return <span className={cn(pill, STATUS_TONES[status])}>{STATUS_LABELS[status]}</span>;
}

type Urgency = "expired" | "critical" | "soon" | "upcoming" | null;

/** How close a held instrument is to expiry: expired, 7 days, 30 days, 60 days. */
export const expiryUrgency = (daysLeft: number | null, status: InstrumentStatus): Urgency => {
  if (daysLeft === null || status === "released" || status === "invoked") return null;
  if (daysLeft < 0) return "expired";
  if (daysLeft <= 7) return "critical";
  if (daysLeft <= 30) return "soon";
  if (daysLeft <= 60) return "upcoming";
  return null;
};

/** Background for a table row that is expiring soon or has expired. */
export const urgencyRowClass = (urgency: Urgency): string =>
  urgency === "expired" || urgency === "critical"
    ? "bg-destructive/5 hover:bg-destructive/10"
    : urgency === "soon"
      ? "bg-amber-500/5 hover:bg-amber-500/10"
      : "";

const URGENCY_TONES: Record<Exclude<Urgency, null>, string> = {
  expired: "border-destructive/30 bg-destructive/10 text-destructive",
  critical: "border-destructive/30 bg-destructive/10 text-destructive",
  soon: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  upcoming: "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
};

export function ExpiryBadge({ daysLeft, status }: { daysLeft: number | null; status: InstrumentStatus }) {
  const urgency = expiryUrgency(daysLeft, status);
  if (!urgency || daysLeft === null) return null;
  const text =
    daysLeft < 0 ? `${-daysLeft} day${daysLeft === -1 ? "" : "s"} ago` : daysLeft === 0 ? "Today" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`;
  return <span className={cn(pill, URGENCY_TONES[urgency])}>{text}</span>;
}
