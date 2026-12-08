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
import { supplyAPI, supplyError, type InventoryItem, type ItemInput } from "@/lib/api/supplyAPI";
import { useReference } from "./useReference";

const EMPTY = { code: "", name: "", unit: "", category: "", hsnCode: "", gstRate: "18", reorderLevel: "", description: "", active: true };

export function ItemFormDialog({
  open, item, categories, onClose, onSaved,
}: {
  open: boolean;
  item: InventoryItem | null;
  categories: string[];
  onClose: () => void;
  onSaved: (item: InventoryItem) => void;
}) {
  const reference = useReference();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm(item ? {
      code: item.code,
      name: item.name,
      unit: item.unit,
      category: item.category ?? "",
      hsnCode: item.hsnCode ?? "",
      gstRate: String(item.gstRate),
      reorderLevel: item.reorderLevel ? String(item.reorderLevel) : "",
      description: item.description ?? "",
      active: item.active,
    } : EMPTY);
  }, [open, item]);

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => setForm(prev => ({ ...prev, [key]: value }));

  const valid = form.code.trim() && form.name.trim() && form.unit && (!form.hsnCode.trim() || /^\d{4,8}$/.test(form.hsnCode.trim()));

  const save = async () => {
    const input: ItemInput = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      unit: form.unit,
      category: form.category.trim(),
      hsnCode: form.hsnCode.trim(),
      gstRate: Number(form.gstRate),
      reorderLevel: form.reorderLevel === "" ? 0 : Number(form.reorderLevel),
      description: form.description.trim(),
      active: form.active,
    };
    setSaving(true);
    try {
      const saved = item ? await supplyAPI.updateItem(item._id, input) : await supplyAPI.createItem(input);
      toast.success(item ? "Item updated" : "Item added");
      onSaved(saved);
    } catch (error) {
      toast.error(supplyError(error, "Could not save the item"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={value => !value && !saving && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{item ? `Edit ${item.code}` : "Add item"}</DialogTitle>
          <DialogDescription>A material or consumable kept in site stores. The unit cannot change once the item has stock movements.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="item-code">Code</Label>
            <Input id="item-code" maxLength={30} value={form.code} onChange={e => set("code", e.target.value.toUpperCase())} placeholder="e.g. CEM-OPC53" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="item-unit">Unit</Label>
            <Select value={form.unit} onValueChange={v => set("unit", v)}>
              <SelectTrigger id="item-unit"><SelectValue placeholder="Choose a unit" /></SelectTrigger>
              <SelectContent>
                {(reference?.units ?? []).map(unit => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="item-name">Name</Label>
            <Input id="item-name" maxLength={150} value={form.name} onChange={e => set("name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="item-category">Category</Label>
            <Input id="item-category" list="supply-item-categories" maxLength={60} value={form.category} onChange={e => set("category", e.target.value)} />
            <datalist id="supply-item-categories">
              {categories.map(category => <option key={category} value={category} />)}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="item-hsn">HSN code</Label>
            <Input id="item-hsn" inputMode="numeric" maxLength={8} value={form.hsnCode} onChange={e => set("hsnCode", e.target.value.replace(/\D/g, ""))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="item-gst">GST rate</Label>
            <Select value={form.gstRate} onValueChange={v => set("gstRate", v)}>
              <SelectTrigger id="item-gst"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(reference?.gstRates ?? [0, 5, 12, 18, 28]).map(rate => <SelectItem key={rate} value={String(rate)}>{rate}%</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="item-reorder">Reorder level</Label>
            <Input id="item-reorder" type="number" min={0} step="any" value={form.reorderLevel} onChange={e => set("reorderLevel", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="item-description">Description</Label>
            <Textarea id="item-description" rows={2} maxLength={500} value={form.description} onChange={e => set("description", e.target.value)} />
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <Switch id="item-active" checked={form.active} onCheckedChange={v => set("active", v)} />
            <Label htmlFor="item-active">Active</Label>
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
