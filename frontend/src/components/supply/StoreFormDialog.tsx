"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  supplyAPI, supplyError, type InventoryStore, type LocationRef, type ProjectRef, type UserRef
} from "@/lib/api/supplyAPI";
import { ProjectPicker, UserPicker } from "./pickers";

const NONE = "none";

export function StoreFormDialog({
  open, store, onClose, onSaved,
}: {
  open: boolean;
  store: InventoryStore | null;
  onClose: () => void;
  onSaved: (store: InventoryStore) => void;
}) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [project, setProject] = useState<ProjectRef | null>(null);
  const [location, setLocation] = useState(NONE);
  const [storekeeper, setStorekeeper] = useState<UserRef | null>(null);
  const [address, setAddress] = useState("");
  const [active, setActive] = useState(true);
  const [locations, setLocations] = useState<LocationRef[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(store?.name ?? "");
    setCode(store?.code ?? "");
    setProject(store?.project ?? null);
    setLocation(store?.location?._id ?? NONE);
    setStorekeeper(store?.storekeeper ?? null);
    setAddress(store?.address ?? "");
    setActive(store?.active ?? true);
    supplyAPI.locations().then(setLocations).catch(error => toast.error(supplyError(error, "Could not load locations")));
  }, [open, store]);

  const valid = name.trim() && /^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/.test(code.trim());

  const save = async () => {
    const input = {
      name: name.trim(),
      code: code.trim().toUpperCase(),
      project: project?._id ?? "",
      location: location === NONE ? "" : location,
      storekeeper: storekeeper?._id ?? "",
      address: address.trim(),
      active,
    };
    setSaving(true);
    try {
      const saved = store ? await supplyAPI.updateStore(store._id, input) : await supplyAPI.createStore(input);
      toast.success(store ? "Store updated" : "Store added");
      onSaved(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not save the store"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{store ? `Edit ${store.code}` : "Add store"}</DialogTitle>
          <DialogDescription>A site store for a project, or a central warehouse with no project.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="store-code">Code</Label>
            <Input id="store-code" maxLength={20} value={code} onChange={e => setCode(e.target.value.toUpperCase())} placeholder="e.g. NH48-STR" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="store-name">Name</Label>
            <Input id="store-name" maxLength={120} value={name} onChange={e => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Project (leave empty for a central store)</Label>
            <ProjectPicker value={project} onChange={setProject} placeholder="No project" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="store-location">Location</Label>
            <Select value={location} onValueChange={setLocation}>
              <SelectTrigger id="store-location"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>None</SelectItem>
                {locations.map(l => <SelectItem key={l._id} value={l._id}>{l.code ? `${l.code} · ${l.name}` : l.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Storekeeper</Label>
            <UserPicker value={storekeeper} onChange={setStorekeeper} placeholder="None" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="store-address">Address</Label>
            <Textarea id="store-address" rows={2} maxLength={300} value={address} onChange={e => setAddress(e.target.value)} />
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch id="store-active" checked={active} onCheckedChange={setActive} />
            <Label htmlFor="store-active">Active</Label>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving || !valid} className="gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
