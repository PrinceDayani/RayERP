"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowLeft, Pencil } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Field } from "@/components/quality/common";
import { PhotoGallery } from "@/components/quality/PhotoGallery";
import { ToolboxTalkFormDialog } from "@/components/safety/ToolboxTalkFormDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useAuth } from "@/contexts/AuthContext";
import { errorMessage, formatDateTime, formatDay } from "@/lib/api/qualityAPI";
import { employeeName, safetyAPI, type ToolboxTalk } from "@/lib/api/safetyAPI";

const MAX_PHOTOS = 10;

export default function ToolboxTalkDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = usePermissions();
  const { user } = useAuth();

  const [talk, setTalk] = useState<ToolboxTalk | null>(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setTalk(await safetyAPI.toolboxTalk(id));
    } catch (error) {
      if ((error as { response?: { status?: number } })?.response?.status === 404) setMissing(true);
      else toast.error(errorMessage(error, "Could not load the toolbox talk"));
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  if (missing) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          This toolbox talk does not exist or you cannot see it. <Link href="/dashboard/safety/toolbox-talks" className="text-[#970E2C] underline">Back to toolbox talks</Link>
        </CardContent>
      </Card>
    );
  }
  if (!talk) return <Skeleton className="h-96 w-full" />;

  // The person who recorded or conducted the talk, or a safety manager, may change it.
  const me = user?._id;
  const canEdit = hasPermission("safety.report") &&
    (hasPermission("safety.manage") || (!!me && (talk.createdBy?._id === me || talk.conductedBy?._id === me)));
  const attendees = talk.attendees || [];
  const unnamed = Math.max(0, talk.attendeeCount - attendees.length);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <Link href="/dashboard/safety/toolbox-talks" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Toolbox talks
          </Link>
          <h2 className="text-lg font-semibold">{talk.tbtNumber} · {talk.topic}</h2>
        </div>
        {canEdit && (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Edit
          </Button>
        )}
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Project">{talk.project?.name}</Field>
            <Field label="Date">{formatDay(talk.date)}</Field>
            <Field label="Location">{talk.location}</Field>
            <Field label="Conducted by">{talk.conductedBy?.name}</Field>
            <Field label="Duration">{talk.durationMinutes ? `${talk.durationMinutes} minutes` : null}</Field>
            <Field label="Recorded by">{talk.createdBy?.name}{talk.createdAt ? ` · ${formatDateTime(talk.createdAt)}` : ""}</Field>
            {talk.notes && <Field label="Notes" wide><span className="whitespace-pre-wrap">{talk.notes}</span></Field>}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Attendance</CardTitle>
          <CardDescription>
            {talk.attendeeCount} attended{attendees.length ? `, ${attendees.length} named` : ""}{unnamed && attendees.length ? `, ${unnamed} not named` : ""}.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {attendees.length === 0 ? (
            <p className="text-sm text-muted-foreground">Only the head count was recorded.</p>
          ) : (
            <ul className="grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {attendees.map((a, i) => (
                <li key={`${a.employee?._id ?? a.name}-${i}`} className="flex items-baseline gap-2">
                  <span>{a.employee ? employeeName(a.employee) || a.name : a.name}</span>
                  {a.employee?.employeeId ? (
                    <span className="text-xs text-muted-foreground">{a.employee.employeeId}</span>
                  ) : !a.employee ? (
                    <span className="text-xs text-muted-foreground">not an employee</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Photos</CardTitle>
        </CardHeader>
        <CardContent>
          <PhotoGallery
            photos={talk.photos}
            urlFor={photoId => safetyAPI.toolboxTalkPhotoUrl(id, photoId)}
            onUpload={canEdit ? async file => setTalk(await safetyAPI.uploadToolboxTalkPhoto(id, file)) : undefined}
            max={MAX_PHOTOS}
          />
        </CardContent>
      </Card>

      <ToolboxTalkFormDialog
        open={editing}
        talk={talk}
        onClose={() => setEditing(false)}
        onSaved={saved => { setTalk(saved); setEditing(false); }}
      />
    </div>
  );
}
