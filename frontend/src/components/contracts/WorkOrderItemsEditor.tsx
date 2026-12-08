"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { LookupBoqItem } from "@/lib/api/contractsAPI";
import { formatINR } from "./format";

export interface WorkOrderItemDraft { description: string; unit: string; quantity: string; unitRate: string; boqItemId: string }

export const blankWorkOrderItem = (): WorkOrderItemDraft => ({ description: "", unit: "", quantity: "", unitRate: "", boqItemId: "" });

export const workOrderItemsTotal = (items: WorkOrderItemDraft[]) =>
  items.reduce((sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitRate) || 0), 0);

export const workOrderItemsPayload = (items: WorkOrderItemDraft[]) =>
  items
    .filter(item => item.description.trim() && item.unit.trim())
    .map(item => ({
      description: item.description.trim(),
      unit: item.unit.trim(),
      quantity: Number(item.quantity) || 0,
      unitRate: Number(item.unitRate) || 0,
      boqItemId: item.boqItemId || undefined,
    }));

/**
 * Work-order items at the subcontractor's rates. Linking an item to a BOQ item copies its
 * description and unit; subcontract measurements and bills are made against these items.
 */
export function WorkOrderItemsEditor({
  items, boqItems, onChange,
}: {
  items: WorkOrderItemDraft[];
  boqItems: LookupBoqItem[];
  onChange: (items: WorkOrderItemDraft[]) => void;
}) {
  const update = (index: number, patch: Partial<WorkOrderItemDraft>) => onChange(items.map((item, i) => (i === index ? { ...item, ...patch } : item)));

  return (
    <div className="space-y-2">
      {items.map((item, index) => (
        <div key={index} className="grid grid-cols-12 gap-2 rounded-md border p-2">
          <div className="col-span-12">
            <Select
              value={item.boqItemId || "none"}
              onValueChange={value => {
                if (value === "none") return update(index, { boqItemId: "" });
                const linked = boqItems.find(b => b._id === value);
                update(index, { boqItemId: value, description: item.description || linked?.description || "", unit: item.unit || linked?.unit || "" });
              }}
            >
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{boqItems.length ? "Not linked to a BOQ item" : "No active BOQ to link"}</SelectItem>
                {boqItems.map(b => <SelectItem key={b._id} value={b._id}>{b.itemCode} — {b.description} ({b.unit})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Input className="col-span-12 h-8 md:col-span-5" placeholder="Description" maxLength={1000} value={item.description}
            onChange={e => update(index, { description: e.target.value })} aria-label={`Item ${index + 1} description`} />
          <Input className="col-span-3 h-8 md:col-span-1" placeholder="Unit" maxLength={30} value={item.unit}
            onChange={e => update(index, { unit: e.target.value })} aria-label={`Item ${index + 1} unit`} />
          <Input className="col-span-4 h-8 text-right md:col-span-2" type="number" min="0" step="any" placeholder="Qty" value={item.quantity}
            onChange={e => update(index, { quantity: e.target.value })} aria-label={`Item ${index + 1} quantity`} />
          <Input className="col-span-4 h-8 text-right md:col-span-2" type="number" min="0" step="any" placeholder="Rate" value={item.unitRate}
            onChange={e => update(index, { unitRate: e.target.value })} aria-label={`Item ${index + 1} rate`} />
          <div className="col-span-1 flex items-center justify-end text-xs tabular-nums md:col-span-1">
            {formatINR((Number(item.quantity) || 0) * (Number(item.unitRate) || 0)).replace(".00", "")}
          </div>
          <Button type="button" variant="ghost" size="sm" className="col-span-12 justify-self-end md:col-span-1" aria-label={`Remove item ${index + 1}`}
            onClick={() => onChange(items.filter((_, i) => i !== index))}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
      <div className="flex items-center justify-between">
        <Button type="button" variant="outline" size="sm" className="gap-1" disabled={items.length >= 200} onClick={() => onChange([...items, blankWorkOrderItem()])}>
          <Plus className="h-4 w-4" /> Add item
        </Button>
        <span className="text-sm">Items total <span className="font-medium tabular-nums">{formatINR(workOrderItemsTotal(items))}</span></span>
      </div>
    </div>
  );
}
