"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { plantAPI, plantError, type Deployment } from "@/lib/api/plantAPI";
import { todayLocal } from "./format";
import { useLookup } from "./useLookup";

/**
 * Deploys a machine to a project, or edits an existing deployment's dates, site and remarks.
 * The server refuses spans that overlap another deployment of the same machine.
 */
export function DeployDialog({
  open, equipmentId, equipmentLabel, deployment, onClose, onSaved,
}: {
  open: boolean;
  equipmentId: string;
  equipmentLabel: string;
  deployment?: Deployment | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [project, setProject] = useState("");
  const [site, setSite] = useState("");
  const [fromDate, setFromDate] = useState(todayLocal());
  const [toDate, setToDate] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const projects = useLookup(() => plantAPI.projects(), open && !deployment);

  useEffect(() => {
    if (!open) return;
    setProject(deployment?.project?._id || "");
    setSite(deployment?.site || "");
    setFromDate(deployment?.fromDate || todayLocal());
    setToDate(deployment?.toDate || "");
    setRemarks(deployment?.remarks || "");
  }, [open, deployment]);

  const save = async () => {
    setSaving(true);
    try {
      if (deployment) {
        await plantAPI.updateDeployment(deployment._id, { site, fromDate, toDate: toDate || null, remarks });
        toast.success("Deployment updated");
      } else {
        await plantAPI.deploy({ equipment: equipmentId, project, site, fromDate, toDate: toDate || undefined, remarks });
        toast.success(`${equipmentLabel} deployed`);
      }
      onSaved();
    } catch (error) {
      toast.error(plantError(error, "Could not save the deployment"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{deployment ? "Edit deployment" : `Deploy ${equipmentLabel}`}</DialogTitle>
          <DialogDescription>Leave the end date blank for an open-ended deployment; release it when the machine leaves site.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project</Label>
            {deployment ? (
              <Input value={deployment.project?.name || ""} disabled />
            ) : (
              <Select value={project} onValueChange={setProject}>
                <SelectTrigger><SelectValue placeholder={projects === null ? "Loading…" : projects.length ? "Choose a project" : "No projects available"} /></SelectTrigger>
                <SelectContent>
                  {(projects || []).map(p => <SelectItem key={p._id} value={p._id}>{p.name}{p.jobNumber ? ` · ${p.jobNumber}` : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="deploy-site">Site / location</Label>
            <Input id="deploy-site" value={site} onChange={e => setSite(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deploy-from">From</Label>
            <Input id="deploy-from" type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="deploy-to">To (planned)</Label>
            <Input id="deploy-to" type="date" value={toDate} min={fromDate} onChange={e => setToDate(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="deploy-remarks">Remarks</Label>
            <Textarea id="deploy-remarks" rows={2} value={remarks} onChange={e => setRemarks(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || (!deployment && !project) || !fromDate} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            {deployment ? "Save" : "Deploy"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
