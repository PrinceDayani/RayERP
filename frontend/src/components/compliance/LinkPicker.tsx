"use client";

import { useEffect, useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { complianceAPI, type LookupItem } from "@/lib/api/complianceAPI";

export interface PickedLink { id: string; label: string }

interface LinkPickerProps {
  kind: "project" | "tender" | "contact";
  placeholder: string;
  value: PickedLink | null;
  onChange: (value: PickedLink | null) => void;
}

/** Searchable picker for the project, tender or contact an instrument relates to. */
export function LinkPicker({ kind, placeholder, value, onChange }: LinkPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<LookupItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const found = await complianceAPI.lookup(kind, query);
        if (!cancelled) { setItems(found); setFailed(false); }
      } catch {
        if (!cancelled) { setItems([]); setFailed(true); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [open, query, kind]);

  return (
    <div className="flex gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" role="combobox" aria-expanded={open} className="w-full justify-between font-normal">
            <span className={cn("truncate", !value && "text-muted-foreground")}>{value?.label || placeholder}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[280px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search…" value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandEmpty>{loading ? "Searching…" : failed ? "Could not search" : "Nothing found"}</CommandEmpty>
              <CommandGroup>
                {items.map(item => (
                  <CommandItem
                    key={item._id}
                    value={item._id}
                    onSelect={() => {
                      onChange({ id: item._id, label: item.detail ? `${item.label} (${item.detail})` : item.label });
                      setOpen(false);
                    }}
                  >
                    <Check className={cn("mr-2 h-4 w-4", value?.id === item._id ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{item.label}</span>
                    {item.detail && <span className="ml-2 truncate text-xs text-muted-foreground">{item.detail}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value && (
        <Button variant="ghost" size="icon" aria-label="Clear" onClick={() => onChange(null)}>
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
