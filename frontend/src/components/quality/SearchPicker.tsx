"use client";

import { useEffect, useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { PickerOption } from "@/lib/api/qualityAPI";

interface SearchPickerProps {
  value: PickerOption | null;
  onChange: (value: PickerOption | null) => void;
  /** Options matching the typed text; called again when [reloadKey] changes. */
  search: (query: string) => Promise<PickerOption[]>;
  placeholder: string;
  reloadKey?: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
}

/** Searchable single choice: projects, people, employees, BOQ lines. */
export function SearchPicker({ value, onChange, search, placeholder, reloadKey, disabled, clearable = true, className }: SearchPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<PickerOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const found = await search(query.trim());
        if (!cancelled) { setItems(found); setFailed(false); }
      } catch {
        if (!cancelled) { setItems([]); setFailed(true); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
    // search is recreated by callers on every render; reloadKey says when its source changed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query, reloadKey]);

  return (
    <div className={cn("flex gap-1", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" aria-expanded={open} disabled={disabled} className="w-full justify-between font-normal">
            <span className={cn("truncate", !value && "text-muted-foreground")}>{value?.label || placeholder}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[260px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search…" value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandEmpty>{loading ? "Searching…" : failed ? "Could not search" : "Nothing found"}</CommandEmpty>
              <CommandGroup>
                {items.map(item => (
                  <CommandItem
                    key={item.id}
                    value={item.id}
                    onSelect={() => { onChange(item); setOpen(false); }}
                  >
                    <Check className={cn("mr-2 h-4 w-4 shrink-0", value?.id === item.id ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{item.label}</span>
                    {item.detail && <span className="ml-2 truncate text-xs text-muted-foreground">{item.detail}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {clearable && value && !disabled && (
        <Button variant="ghost" size="icon" aria-label="Clear" onClick={() => onChange(null)}>
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}

/** Client-side text filter for pickers whose options are loaded in one go (a project's people). */
export const filterOptions = (options: PickerOption[], query: string) => {
  const q = query.toLowerCase();
  return q ? options.filter(o => `${o.label} ${o.detail ?? ""}`.toLowerCase().includes(q)) : options;
};
