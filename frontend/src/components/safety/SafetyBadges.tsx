"use client";

import { Pill, type Tone } from "@/components/quality/common";
import {
  AUDIT_RESPONSE_LABELS, AUDIT_STATUS_LABELS, INCIDENT_CLASSIFICATION_LABELS, INCIDENT_SEVERITY_LABELS,
  INCIDENT_STATUS_LABELS, OPEN_PERMIT_STATUSES, PERMIT_STATUS_LABELS,
  type ActionStatus, type AuditResponse, type AuditStatus, type IncidentClassification, type IncidentSeverity,
  type IncidentStatus, type PermitStatus
} from "@/lib/api/safetyAPI";

const INCIDENT_STATUS_TONES: Record<IncidentStatus, Tone> = {
  open: "red",
  acknowledged: "amber",
  investigating: "purple",
  resolved: "blue",
  closed: "gray",
};

const SEVERITY_TONES: Record<IncidentSeverity, Tone> = { low: "gray", medium: "amber", high: "red", critical: "red" };

const CLASSIFICATION_TONES: Record<IncidentClassification, Tone> = {
  near_miss: "blue",
  first_aid: "green",
  medical_treatment: "amber",
  lost_time: "red",
  fatal: "red",
  property_damage: "purple",
};

const PERMIT_STATUS_TONES: Record<PermitStatus, Tone> = {
  requested: "amber",
  approved: "blue",
  active: "green",
  closed: "gray",
  cancelled: "gray",
};

const RESPONSE_TONES: Record<AuditResponse, Tone> = { compliant: "green", non_compliant: "red", not_applicable: "gray" };

export function IncidentStatusBadge({ status }: { status: IncidentStatus }) {
  return <Pill tone={INCIDENT_STATUS_TONES[status]}>{INCIDENT_STATUS_LABELS[status]}</Pill>;
}

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  return (
    <Pill tone={SEVERITY_TONES[severity]} className={severity === "critical" ? "font-semibold uppercase" : ""}>
      {INCIDENT_SEVERITY_LABELS[severity]}
    </Pill>
  );
}

export function ClassificationBadge({ classification }: { classification?: IncidentClassification }) {
  if (!classification) return <Pill tone="gray">Unclassified</Pill>;
  return <Pill tone={CLASSIFICATION_TONES[classification]}>{INCIDENT_CLASSIFICATION_LABELS[classification]}</Pill>;
}

/** True for a permit still requested, approved or active after its validity ended. */
export const permitExpired = (permit: { status: PermitStatus; validTo: string }) =>
  OPEN_PERMIT_STATUSES.includes(permit.status) && new Date(permit.validTo).getTime() < Date.now();

export function PermitStatusBadge({ status, validTo }: { status: PermitStatus; validTo?: string }) {
  return (
    <span className="inline-flex flex-wrap gap-1">
      <Pill tone={PERMIT_STATUS_TONES[status]}>{PERMIT_STATUS_LABELS[status]}</Pill>
      {validTo && permitExpired({ status, validTo }) && <Pill tone="red">Past validity</Pill>}
    </span>
  );
}

export function AuditStatusBadge({ status }: { status: AuditStatus }) {
  return <Pill tone={status === "completed" ? "green" : "amber"}>{AUDIT_STATUS_LABELS[status]}</Pill>;
}

export function ResponseBadge({ response }: { response?: AuditResponse }) {
  if (!response) return <Pill tone="gray">Not answered</Pill>;
  return <Pill tone={RESPONSE_TONES[response]}>{AUDIT_RESPONSE_LABELS[response]}</Pill>;
}

/** An action's state; open actions past their due date show as overdue. */
export function ActionStatusBadge({ status, dueDate }: { status?: ActionStatus; dueDate?: string }) {
  if (status === "done") return <Pill tone="green">Done</Pill>;
  if (dueDate && new Date(dueDate).getTime() < startOfToday()) return <Pill tone="red">Overdue</Pill>;
  return <Pill tone="amber">Open</Pill>;
}

const startOfToday = () => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
};

/** Audit score with a colour: 90+ good, 75+ fair, below that poor. */
export function ScoreBadge({ score }: { score?: number | null }) {
  if (score === undefined || score === null) return <span className="text-muted-foreground">—</span>;
  const tone: Tone = score >= 90 ? "green" : score >= 75 ? "amber" : "red";
  return <Pill tone={tone}>{score}%</Pill>;
}
