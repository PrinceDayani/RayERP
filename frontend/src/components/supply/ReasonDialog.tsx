"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Confirms an action, optionally asking for a reason or note (cancel, reject, return for changes). */
export function ReasonDialog({
  open, title, description, confirmLabel, label = "Reason", ask = "required", destructive, onClose, onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  label?: string;
  /** required: a reason must be given; optional: may be left blank; none: a plain confirmation. */
  ask?: "required" | "optional" | "none";
  destructive?: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setReason("");
  }, [open]);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm(reason.trim());
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {ask !== "none" && (
          <div className="space-y-1.5">
            <Label htmlFor="supply-reason">{label}{ask === "optional" ? " (optional)" : ""}</Label>
            <Textarea id="supply-reason" rows={3} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} />
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Back</Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            onClick={confirm}
            disabled={busy || (ask === "required" && !reason.trim())}
            className="gap-2"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
