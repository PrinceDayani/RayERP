"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Check, CheckCircle2, Circle, ClipboardList, Lock, MapPin, RotateCcw, Search, Tags } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Field, NoteDialog } from "@/components/quality/common";
import { PhotoGallery } from "@/components/quality/PhotoGallery";
import { ActionStatusBadge, ClassificationBadge, IncidentStatusBadge, SeverityBadge } from "@/components/safety/SafetyBadges";
import { ClassifyIncidentDialog, InvestigationDialog } from "@/components/safety/IncidentDialogs";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, formatDateTime, formatDay, personName, type PersonRef } from "@/lib/api/qualityAPI";
import {
  INCIDENT_CATEGORY_LABELS, LOST_TIME_CLASSIFICATIONS, ROOT_CAUSE_CLASSIFICATIONS, safetyAPI,
  type Incident, type IncidentStatusChange, type InvestigationAction
} from "@/lib/api/safetyAPI";

const MAX_PHOTOS = 20;

const ownerId = (owner: PersonRef | string) => (typeof owner === "object" ? owner._id : owner);

export default function IncidentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = usePermissions();
  const { user } = useAuth();
  const canManage = hasPermission("safety.manage");
  const canReport = hasPermission("safety.report");

  const [incident, setIncident] = useState<Incident | null>(null);
  const [missing, setMissing] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [investigating, setInvestigating] = useState(false);
  const [noteFor, setNoteFor] = useState<"resolved" | "closed" | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setIncident(await safetyAPI.incident(id));
    } catch (error) {
      if ((error as { response?: { status?: number } })?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the incident"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const changeStatus = async (status: IncidentStatusChange, note?: string) => {
    setBusy(true);
    try {
      setIncident(await safetyAPI.setIncidentStatus(id, status, note));
      toast.success("Incident updated");
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the incident"));
      throw error;
    } finally {
      setBusy(false);
    }
  };

  const toggleAction = async (action: InvestigationAction) => {
    if (!action._id) return;
    try {
      setIncident(await safetyAPI.updateInvestigationAction(id, action._id, action.status === "done" ? "open" : "done"));
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the action"));
    }
  };

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This incident does not exist or you cannot see it. <Link href="/dashboard/safety/incidents" className="text-[#970E2C] underline">Back to incidents</Link>
        </CardContent>
      </Card>
    );
  }
  if (!incident) return <Skeleton className="h-96 w-full" />;

  const closed = incident.status === "closed";
  const investigation = incident.investigation;
  const actions = investigation?.actions || [];
  const me = user?._id;

  const closingRules = [
    { ok: !!incident.classification, text: "Classified" },
    { ok: actions.every(a => a.status === "done"), text: "Every investigation action done" },
    ...(incident.classification && ROOT_CAUSE_CLASSIFICATIONS.includes(incident.classification)
      ? [{ ok: !!investigation?.rootCause, text: "Root cause recorded" }]
      : []),
  ];
  const canClose = closingRules.every(r => r.ok);

  const timeline = [
    { label: "Reported", at: incident.createdAt, by: incident.reportedBy, note: undefined as string | undefined },
    { label: "Acknowledged", at: incident.acknowledgedAt, by: incident.acknowledgedBy, note: undefined },
    { label: "Investigation started", at: investigation?.startedAt, by: investigation?.investigator, note: undefined },
    { label: "Investigation completed", at: investigation?.completedAt, by: undefined, note: undefined },
    { label: "Resolved", at: incident.resolvedAt, by: incident.resolvedBy, note: incident.resolutionNote },
    { label: "Closed", at: incident.closedAt, by: incident.closedBy, note: incident.closureNote },
  ].filter(step => step.at);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/safety/incidents" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Incidents
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{INCIDENT_CATEGORY_LABELS[incident.category]} · {formatDateTime(incident.occurredAt)}</h2>
            <IncidentStatusBadge status={incident.status} />
            <SeverityBadge severity={incident.severity} />
            <ClassificationBadge classification={incident.classification} />
          </div>
        </div>
        {canManage && !closed && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setClassifying(true)}>
              <Tags className="h-4 w-4" /> Classify
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setInvestigating(true)}>
              <Search className="h-4 w-4" /> {investigation ? "Edit investigation" : "Investigate"}
            </Button>
            {incident.status === "open" && (
              <Button variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={() => changeStatus("acknowledged").catch(() => undefined)}>
                <Check className="h-4 w-4" /> Acknowledge
              </Button>
            )}
            {incident.status === "resolved" && (
              <Button variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={() => changeStatus("investigating").catch(() => undefined)}>
                <RotateCcw className="h-4 w-4" /> Reopen investigation
              </Button>
            )}
            {incident.status !== "resolved" && (
              <Button variant="outline" size="sm" className="gap-1.5" disabled={busy} onClick={() => setNoteFor("resolved")}>
                <CheckCircle2 className="h-4 w-4" /> Resolve
              </Button>
            )}
            <Button size="sm" className="gap-1.5" disabled={busy || !canClose} onClick={() => setNoteFor("closed")} title={canClose ? undefined : "See the closing checks"}>
              <Lock className="h-4 w-4" /> Close
            </Button>
          </div>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Report</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="whitespace-pre-wrap text-sm">{incident.description}</p>
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Reported by">{incident.reportedBy?.name}</Field>
              <Field label="Occurred">{formatDateTime(incident.occurredAt)}</Field>
              <Field label="Project">{incident.project?.name}</Field>
              <Field label="Classification">
                {incident.classification ? <ClassificationBadge classification={incident.classification} /> : null}
              </Field>
              {incident.classification && LOST_TIME_CLASSIFICATIONS.includes(incident.classification) && (
                <Field label="Lost-time days">{incident.lostTimeDays ?? 0}</Field>
              )}
              <Field label="Location">
                {incident.location && (
                  <a
                    href={`https://www.google.com/maps?q=${incident.location.lat},${incident.location.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[#970E2C] hover:underline"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {incident.location.address || `${incident.location.lat.toFixed(5)}, ${incident.location.lng.toFixed(5)}`}
                  </a>
                )}
              </Field>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">History</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3">
              {timeline.map(step => (
                <li key={step.label} className="flex gap-2 text-sm">
                  <Circle className="mt-1 h-2.5 w-2.5 shrink-0 fill-[#970E2C] text-[#970E2C]" />
                  <div>
                    <p className="font-medium">{step.label}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(step.at)}{personName(step.by) ? ` · ${personName(step.by)}` : ""}
                    </p>
                    {step.note && <p className="mt-0.5 whitespace-pre-wrap text-xs">{step.note}</p>}
                  </div>
                </li>
              ))}
            </ol>
            {canManage && !closed && (
              <div className="mt-4 space-y-1 rounded-md border p-3">
                <p className="text-xs font-medium">Before closing</p>
                {closingRules.map(rule => (
                  <p key={rule.text} className={`flex items-center gap-1.5 text-xs ${rule.ok ? "text-emerald-700 dark:text-emerald-400" : "text-muted-foreground"}`}>
                    {rule.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />} {rule.text}
                  </p>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="h-4 w-4" /> Investigation</CardTitle>
          <CardDescription>
            {investigation
              ? investigation.completedAt ? `Completed ${formatDateTime(investigation.completedAt)}` : "In progress"
              : "Not started."}
          </CardDescription>
        </CardHeader>
        {investigation && (
          <CardContent className="space-y-4">
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Investigator">{investigation.investigator?.name}</Field>
              <Field label="Immediate cause" wide>
                {investigation.immediateCause && <span className="whitespace-pre-wrap">{investigation.immediateCause}</span>}
              </Field>
              <Field label="Root cause" wide>
                {investigation.rootCause && <span className="whitespace-pre-wrap">{investigation.rootCause}</span>}
              </Field>
              <Field label="Findings" wide>
                {investigation.findings && <span className="whitespace-pre-wrap">{investigation.findings}</span>}
              </Field>
            </dl>
            <div className="space-y-2">
              <p className="text-sm font-medium">Actions</p>
              {actions.length === 0 ? (
                <p className="text-sm text-muted-foreground">No actions recorded.</p>
              ) : (
                <ul className="divide-y rounded-md border">
                  {actions.map(action => {
                    const mine = !!me && ownerId(action.owner) === me;
                    return (
                      <li key={action._id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                        <div className="min-w-0 space-y-0.5">
                          <p className="whitespace-pre-wrap">{action.description}</p>
                          <p className="text-xs text-muted-foreground">
                            {personName(action.owner)} · due {formatDay(action.dueDate)}
                            {action.completedAt ? ` · done ${formatDateTime(action.completedAt)}${action.completedBy ? ` by ${action.completedBy.name}` : ""}` : ""}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <ActionStatusBadge status={action.status} dueDate={action.dueDate} />
                          {!closed && (mine || canManage) && (
                            <Button variant="outline" size="sm" onClick={() => toggleAction(action)}>
                              {action.status === "done" ? "Reopen" : "Mark done"}
                            </Button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </CardContent>
        )}
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Photos</CardTitle>
        </CardHeader>
        <CardContent>
          <PhotoGallery
            photos={incident.photos}
            urlFor={photoId => safetyAPI.incidentPhotoUrl(id, photoId)}
            onUpload={canReport && !closed ? async file => setIncident(await safetyAPI.uploadIncidentPhoto(id, file)) : undefined}
            max={MAX_PHOTOS}
          />
        </CardContent>
      </Card>

      <ClassifyIncidentDialog
        open={classifying}
        incident={incident}
        onClose={() => setClassifying(false)}
        onSaved={saved => { setIncident(saved); setClassifying(false); }}
      />
      <InvestigationDialog
        open={investigating}
        incident={incident}
        onClose={() => setInvestigating(false)}
        onSaved={saved => { setIncident(saved); setInvestigating(false); }}
      />
      <NoteDialog
        open={noteFor !== null}
        title={noteFor === "closed" ? "Close incident" : "Resolve incident"}
        description={noteFor === "closed" ? "A closed incident can no longer be changed." : "The reporter is told it is resolved."}
        label={noteFor === "closed" ? "Closure note" : "Resolution note"}
        confirmLabel={noteFor === "closed" ? "Close incident" : "Resolve"}
        onClose={() => setNoteFor(null)}
        onConfirm={note => changeStatus(noteFor!, note || undefined)}
      />
    </div>
  );
}
