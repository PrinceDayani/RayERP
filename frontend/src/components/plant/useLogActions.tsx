"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { plantAPI, plantError, type EquipmentLog } from "@/lib/api/plantAPI";
import { formatDay } from "./format";
import { LogFormDialog } from "./LogFormDialog";
import { ReasonDialog } from "./ReasonDialog";
import type { LogActions } from "./LogTable";

/** Row actions for daily logs (edit, delete, approve, reject, reopen) and the dialogs they open. */
export function useLogActions(reload: () => void): { actions: LogActions; dialogs: React.ReactNode } {
  const [editing, setEditing] = useState<EquipmentLog | null>(null);
  const [rejecting, setRejecting] = useState<EquipmentLog | null>(null);
  const [reopening, setReopening] = useState<EquipmentLog | null>(null);
  const [deleting, setDeleting] = useState<EquipmentLog | null>(null);

  const label = (log: EquipmentLog | null) => (log ? `${log.equipment?.code} on ${formatDay(log.date)}` : "");

  const actions: LogActions = {
    onEdit: setEditing,
    onDelete: setDeleting,
    onReject: setRejecting,
    onReopen: setReopening,
    onApprove: async log => {
      try {
        const approved = await plantAPI.approveLog(log._id);
        toast.success(approved.fuelJournalEntry ? "Log approved; fuel posted to the project" : "Log approved");
        reload();
      } catch (error) {
        toast.error(plantError(error, "Could not approve the log"));
      }
    },
  };

  const dialogs = (
    <>
      <LogFormDialog open={!!editing} log={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
      <ReasonDialog
        open={!!rejecting}
        title={`Reject log for ${label(rejecting)}`}
        description="The person who entered it can correct and resubmit it."
        confirmLabel="Reject"
        onClose={() => setRejecting(null)}
        onConfirm={async reason => {
          try {
            await plantAPI.rejectLog(rejecting!._id, reason);
            toast.success("Log rejected");
            setRejecting(null);
            reload();
          } catch (error) {
            toast.error(plantError(error, "Could not reject the log"));
          }
        }}
      />
      <ReasonDialog
        open={!!reopening}
        title={`Reopen log for ${label(reopening)}`}
        description="The log goes back to submitted for correction, and its fuel posting is reversed."
        confirmLabel="Reopen"
        required={false}
        onClose={() => setReopening(null)}
        onConfirm={async reason => {
          try {
            await plantAPI.reopenLog(reopening!._id, reason || undefined);
            toast.success("Log reopened");
            setReopening(null);
            reload();
          } catch (error) {
            toast.error(plantError(error, "Could not reopen the log"));
          }
        }}
      />
      <AlertDialog open={!!deleting} onOpenChange={open => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete the log for {label(deleting)}?</AlertDialogTitle>
            <AlertDialogDescription>Only logs that are not approved can be deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                try {
                  await plantAPI.deleteLog(deleting!._id);
                  toast.success("Log deleted");
                  reload();
                } catch (error) {
                  toast.error(plantError(error, "Could not delete the log"));
                } finally {
                  setDeleting(null);
                }
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return { actions, dialogs };
}
