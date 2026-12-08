"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface AmountLineDraft { description: string; amount: string }

/** Free-text deduction lines (description and amount), as on "other deductions" and penalties. */
export function AmountLinesEditor({
  label, lines, disabled, onChange,
}: {
  label: string;
  lines: AmountLineDraft[];
  disabled?: boolean;
  onChange: (lines: AmountLineDraft[]) => void;
}) {
  const update = (index: number, patch: Partial<AmountLineDraft>) => onChange(lines.map((line, i) => (i === index ? { ...line, ...patch } : line)));
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {lines.map((line, index) => (
        <div key={index} className="flex gap-2">
          <Input placeholder="Description" maxLength={200} disabled={disabled} value={line.description}
            onChange={e => update(index, { description: e.target.value })} aria-label={`${label} ${index + 1} description`} />
          <Input type="number" min="0" step="0.01" className="w-36 text-right" placeholder="Amount" disabled={disabled} value={line.amount}
            onChange={e => update(index, { amount: e.target.value })} aria-label={`${label} ${index + 1} amount`} />
          {!disabled && (
            <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${label} ${index + 1}`} onClick={() => onChange(lines.filter((_, i) => i !== index))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      ))}
      {!disabled && lines.length < 20 && (
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => onChange([...lines, { description: "", amount: "" }])}>
          <Plus className="h-4 w-4" /> Add line
        </Button>
      )}
    </div>
  );
}

export const toAmountDrafts = (lines?: { description: string; amount: number }[]): AmountLineDraft[] =>
  (lines || []).map(line => ({ description: line.description, amount: String(line.amount) }));

export const fromAmountDrafts = (lines: AmountLineDraft[]) =>
  lines.filter(line => line.description.trim() && Number(line.amount) > 0).map(line => ({ description: line.description.trim(), amount: Number(line.amount) }));
