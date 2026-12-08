"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { NCR_SEVERITY_LABELS, errorMessage, type NcrSeverity } from "@/lib/api/qualityAPI";

interface RaiseNcrDialogProps {
  open: boolean;
  description: string;
  onClose: () => void;
  /** Raises the NCR at the chosen severity. */
  raise: (severity: NcrSeverity) => Promise<{ _id: string; ncrNumber: string }>;
}

/** One-click NCR from a rejected inspection or a failed test; opens the new NCR. */
export function RaiseNcrDialog({ open, description, onClose, raise }: RaiseNcrDialogProps) {
  const router = useRouter();
  const [severity, setSeverity] = useState<NcrSeverity>("major");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) setSeverity("major"); }, [open]);

  const submit = async () => {
    setBusy(true);
    try {
      const ncr = await raise(severity);
      toast.success(`${ncr.ncrNumber} raised`);
      router.push(`/dashboard/quality/ncrs/${ncr._id}`);
    } catch (error) {
      toast.error(errorMessage(error, "Could not raise the NCR"));
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Raise NCR</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Severity</Label>
          <Select value={severity} onValueChange={v => setSeverity(v as NcrSeverity)}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {(Object.keys(NCR_SEVERITY_LABELS) as NcrSeverity[]).map(s => <SelectItem key={s} value={s}>{NCR_SEVERITY_LABELS[s]}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button onClick={submit} disabled={busy} className="gap-2">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Raise NCR
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
