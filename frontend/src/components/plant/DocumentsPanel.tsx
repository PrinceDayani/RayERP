"use client";

import { useState } from "react";
import toast from "react-hot-toast";
import { FileText, Loader2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DOCUMENT_TYPES, plantAPI, plantError, type DocumentType, type EquipmentDocument } from "@/lib/api/plantAPI";
import { DOCUMENT_LABELS, formatDay, todayLocal } from "./format";
import { DueBadge } from "./StatusBadge";

const daysUntil = (day: string) =>
  Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${todayLocal()}T00:00:00Z`)) / 86400000);

// Insurance, fitness, PUC and permit for one machine: one current entry per type.
export function DocumentsPanel({
  equipmentId, documents, canManage, onChanged,
}: { equipmentId: string; documents: EquipmentDocument[]; canManage: boolean; onChanged: (documents: EquipmentDocument[]) => void }) {
  const [editing, setEditing] = useState<{ type: DocumentType; number: string; issuedOn: string; expiresOn: string; notes: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      const { type, ...doc } = editing;
      onChanged(await plantAPI.saveDocument(equipmentId, type, { ...doc, issuedOn: doc.issuedOn || undefined }));
      toast.success(`${DOCUMENT_LABELS[type]} saved`);
      setEditing(null);
    } catch (error) {
      toast.error(plantError(error, "Could not save the document"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (type: DocumentType) => {
    try {
      await plantAPI.deleteDocument(equipmentId, type);
      onChanged(documents.filter(d => d.type !== type));
      toast.success(`${DOCUMENT_LABELS[type]} removed`);
    } catch (error) {
      toast.error(plantError(error, "Could not remove the document"));
    }
  };

  return (
    <div className="grid gap-3 md:grid-cols-2">
      {DOCUMENT_TYPES.map(type => {
        const doc = documents.find(d => d.type === type);
        return (
          <div key={type} className="rounded-lg border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#970E2C]" />
                <span className="font-medium">{DOCUMENT_LABELS[type]}</span>
              </div>
              {doc ? <DueBadge daysLeft={daysUntil(doc.expiresOn)} /> : <span className="text-xs text-muted-foreground">Not recorded</span>}
            </div>
            {doc && (
              <div className="mt-2 space-y-0.5 text-sm">
                {doc.number && <p>No. {doc.number}</p>}
                <p className="text-xs text-muted-foreground">
                  {doc.issuedOn ? `Issued ${formatDay(doc.issuedOn)} · ` : ""}Expires {formatDay(doc.expiresOn)}
                </p>
                {doc.notes && <p className="text-xs text-muted-foreground">{doc.notes}</p>}
              </div>
            )}
            {canManage && (
              <div className="mt-2 flex justify-end gap-1">
                <Button variant="ghost" size="sm" className="gap-1.5"
                  onClick={() => setEditing({ type, number: doc?.number || "", issuedOn: doc?.issuedOn || "", expiresOn: doc?.expiresOn || "", notes: doc?.notes || "" })}>
                  <Pencil className="h-3.5 w-3.5" /> {doc ? "Renew / edit" : "Add"}
                </Button>
                {doc && (
                  <Button variant="ghost" size="icon" aria-label={`Remove ${DOCUMENT_LABELS[type]}`} onClick={() => remove(type)}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}

      <Dialog open={!!editing} onOpenChange={open => !open && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{editing ? DOCUMENT_LABELS[editing.type] : ""}</DialogTitle>
            <DialogDescription>Saving a renewal replaces the previous entry. Reminders go out 30 days before expiry.</DialogDescription>
          </DialogHeader>
          {editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="doc-number">Number</Label>
                <Input id="doc-number" value={editing.number} onChange={e => setEditing({ ...editing, number: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-issued">Issued on</Label>
                <Input id="doc-issued" type="date" value={editing.issuedOn} onChange={e => setEditing({ ...editing, issuedOn: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="doc-expires">Expires on</Label>
                <Input id="doc-expires" type="date" value={editing.expiresOn} onChange={e => setEditing({ ...editing, expiresOn: e.target.value })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="doc-notes">Notes</Label>
                <Textarea id="doc-notes" rows={2} value={editing.notes} onChange={e => setEditing({ ...editing, notes: e.target.value })} />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button onClick={save} disabled={saving || !editing?.expiresOn} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
