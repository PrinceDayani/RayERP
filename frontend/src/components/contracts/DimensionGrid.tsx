"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { formatQty } from "./format";

export interface DimensionDraft {
  key: string;
  description: string;
  nos: string;
  length: string;
  breadth: string;
  depth: string;
  deduct: boolean;
}

const FACTORS = ["nos", "length", "breadth", "depth"] as const;

let nextKey = 0;
export const blankDimension = (): DimensionDraft => ({
  key: `row-${nextKey++}`, description: "", nos: "", length: "", breadth: "", depth: "", deduct: false,
});

/** A row's quantity: the product of the factors filled in; null when none is. */
export const rowQuantity = (row: DimensionDraft): number | null => {
  const factors = FACTORS.map(key => row[key]).filter(value => value.trim() !== "").map(Number);
  if (!factors.length || factors.some(n => !Number.isFinite(n) || n <= 0)) return null;
  return factors.reduce((product, n) => product * n, 1);
};

export const gridTotal = (rows: DimensionDraft[]) =>
  rows.reduce((sum, row) => {
    const quantity = rowQuantity(row);
    return quantity === null ? sum : sum + (row.deduct ? -quantity : quantity);
  }, 0);

/** Measurement-book dimension rows: nos x length x breadth x depth, any factor may be left blank. */
export function DimensionGrid({ rows, unit, onChange }: { rows: DimensionDraft[]; unit?: string; onChange: (rows: DimensionDraft[]) => void }) {
  const update = (key: string, patch: Partial<DimensionDraft>) => onChange(rows.map(row => (row.key === key ? { ...row, ...patch } : row)));
  const total = gridTotal(rows);

  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-2 py-1.5 text-left font-semibold">Description</th>
              <th className="w-20 px-2 py-1.5 text-right font-semibold">Nos</th>
              <th className="w-24 px-2 py-1.5 text-right font-semibold">Length</th>
              <th className="w-24 px-2 py-1.5 text-right font-semibold">Breadth</th>
              <th className="w-24 px-2 py-1.5 text-right font-semibold">Depth / Ht</th>
              <th className="w-16 px-2 py-1.5 text-center font-semibold">Deduct</th>
              <th className="w-28 px-2 py-1.5 text-right font-semibold">Quantity</th>
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const quantity = rowQuantity(row);
              return (
                <tr key={row.key} className="border-t">
                  <td className="px-1 py-1">
                    <Input value={row.description} maxLength={200} placeholder={`Row ${index + 1}`} onChange={e => update(row.key, { description: e.target.value })} className="h-8" />
                  </td>
                  {FACTORS.map(factor => (
                    <td key={factor} className="px-1 py-1">
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        inputMode="decimal"
                        aria-label={`Row ${index + 1} ${factor}`}
                        value={row[factor]}
                        onChange={e => update(row.key, { [factor]: e.target.value } as Partial<DimensionDraft>)}
                        className="h-8 text-right"
                      />
                    </td>
                  ))}
                  <td className="px-1 py-1 text-center">
                    <Checkbox checked={row.deduct} aria-label={`Row ${index + 1} is a deduction`} onCheckedChange={value => update(row.key, { deduct: value === true })} />
                  </td>
                  <td className={`px-2 py-1 text-right tabular-nums ${row.deduct ? "text-rose-600 dark:text-rose-400" : ""}`}>
                    {quantity === null ? "—" : `${row.deduct ? "−" : ""}${formatQty(quantity)}`}
                  </td>
                  <td className="px-1 py-1">
                    <Button type="button" variant="ghost" size="sm" aria-label={`Remove row ${index + 1}`} disabled={rows.length <= 1}
                      onClick={() => onChange(rows.filter(r => r.key !== row.key))}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t bg-muted/30 font-medium">
              <td colSpan={6} className="px-2 py-1.5 text-right">Total</td>
              <td className="px-2 py-1.5 text-right tabular-nums">{formatQty(total)} {unit}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <Button type="button" variant="outline" size="sm" className="gap-1" disabled={rows.length >= 100} onClick={() => onChange([...rows, blankDimension()])}>
        <Plus className="h-4 w-4" /> Add row
      </Button>
    </div>
  );
}
