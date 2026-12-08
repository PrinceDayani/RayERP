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
import { SearchPicker } from "@/components/quality/SearchPicker";
import { dayInput, errorMessage, todayInput, type PickerOption } from "@/lib/api/qualityAPI";
import { PPE_ITEM_LABELS, safetyAPI, type PpeIssue, type PpeItem } from "@/lib/api/safetyAPI";
import { employeeOption, projectOption, searchEmployees, searchProjects } from "./pickers";

interface PpeFormDialogProps {
  open: boolean;
  /** The entry to correct; absent to record a new issue. */
  issue?: PpeIssue | null;
  onClose: () => void;
  onSaved: (issue: PpeIssue) => void;
}

export function PpeFormDialog({ open, issue, onClose, onSaved }: PpeFormDialogProps) {
  const [employee, setEmployee] = useState<PickerOption | null>(null);
  const [item, setItem] = useState<PpeItem>("helmet");
  const [itemDescription, setItemDescription] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [size, setSize] = useState("");
  const [issueDate, setIssueDate] = useState("");
  const [project, setProject] = useState<PickerOption | null>(null);
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setEmployee(employeeOption(issue?.employee));
    setItem(issue?.item ?? "helmet");
    setItemDescription(issue?.itemDescription ?? "");
    setQuantity(issue ? String(issue.quantity) : "1");
    setSize(issue?.size ?? "");
    setIssueDate(issue ? dayInput(issue.issueDate) : todayInput());
    setProject(projectOption(issue?.project));
    setRemarks(issue?.remarks ?? "");
  }, [open, issue]);

  const save = async () => {
    if (!employee) return toast.error("Choose the employee");
    if (item === "other" && !itemDescription.trim()) return toast.error("Describe the item");
    if (!(Number(quantity) >= 1)) return toast.error("Quantity must be at least 1");
    if (!issueDate) return toast.error("Give the issue date");
    if (issueDate > todayInput()) return toast.error("The issue date cannot be in the future");
    setSaving(true);
    try {
      const input = {
        employee: employee.id,
        item,
        itemDescription: itemDescription.trim(),
        quantity,
        size: size.trim(),
        issueDate,
        project: project?.id ?? "",
        remarks: remarks.trim(),
      };
      const saved = issue ? await safetyAPI.updatePpeIssue(issue._id, input) : await safetyAPI.createPpeIssue(input);
      toast.success(issue ? "Entry corrected" : "PPE issue recorded");
      onSaved(saved);
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the PPE issue"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{issue ? "Correct PPE issue" : "Issue PPE"}</DialogTitle>
          <DialogDescription>Protective equipment handed to an employee.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Employee *</Label>
            <SearchPicker value={employee} onChange={setEmployee} search={searchEmployees} placeholder="Search by name or employee code" />
          </div>
          <div className="space-y-1.5">
            <Label>Item *</Label>
            <Select value={item} onValueChange={v => setItem(v as PpeItem)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(PPE_ITEM_LABELS) as PpeItem[]).map(i => <SelectItem key={i} value={i}>{PPE_ITEM_LABELS[i]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ppe-description">Description{item === "other" ? " *" : ""}</Label>
            <Input id="ppe-description" maxLength={120} value={itemDescription} onChange={e => setItemDescription(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ppe-qty">Quantity *</Label>
            <Input id="ppe-qty" type="number" min={1} max={1000} step={1} value={quantity} onChange={e => setQuantity(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ppe-size">Size</Label>
            <Input id="ppe-size" maxLength={20} value={size} onChange={e => setSize(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ppe-date">Issue date *</Label>
            <Input id="ppe-date" type="date" max={todayInput()} value={issueDate} onChange={e => setIssueDate(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project</Label>
            <SearchPicker value={project} onChange={setProject} search={searchProjects} placeholder="Not for a particular project" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ppe-remarks">Remarks</Label>
            <Textarea id="ppe-remarks" rows={2} maxLength={500} value={remarks} onChange={e => setRemarks(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
