"use client";

import { useEffect, useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  supplyAPI,
  type InventoryItem, type InventoryStore, type ProjectRef, type UserRef, type VendorRef
} from "@/lib/api/supplyAPI";
import { itemLabel, projectLabel, storeLabel, vendorLabel } from "./format";

interface SearchPickerProps<T> {
  value: T | null;
  onChange: (value: T | null) => void;
  search: (query: string) => Promise<T[]>;
  getId: (option: T) => string;
  getLabel: (option: T) => string;
  getDetail?: (option: T) => string | undefined;
  placeholder: string;
  disabled?: boolean;
  clearable?: boolean;
  className?: string;
  ariaLabel?: string;
}

/** A searchable picker that asks the server for matches as the user types. */
export function SearchPicker<T>({
  value, onChange, search, getId, getLabel, getDetail, placeholder, disabled, clearable = true, className, ariaLabel,
}: SearchPickerProps<T>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<T[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const found = await search(query.trim());
        if (!cancelled) { setOptions(found); setFailed(false); }
      } catch {
        if (!cancelled) { setOptions([]); setFailed(true); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
    // `search` is recreated each render; the query and open state are what it depends on
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, query]);

  const selectedId = value ? getId(value) : undefined;

  return (
    <div className={cn("flex min-w-0 gap-1", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label={ariaLabel ?? placeholder}
            disabled={disabled}
            className="w-full min-w-0 justify-between font-normal"
          >
            <span className={cn("truncate", !value && "text-muted-foreground")}>{value ? getLabel(value) : placeholder}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[300px] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search…" value={query} onValueChange={setQuery} />
            <CommandList>
              <CommandEmpty>{loading ? "Searching…" : failed ? "Could not search" : "Nothing found"}</CommandEmpty>
              <CommandGroup>
                {options.map(option => {
                  const id = getId(option);
                  const detail = getDetail?.(option);
                  return (
                    <CommandItem
                      key={id}
                      value={id}
                      onSelect={() => {
                        onChange(option);
                        setOpen(false);
                      }}
                    >
                      <Check className={cn("mr-2 h-4 w-4 shrink-0", selectedId === id ? "opacity-100" : "opacity-0")} />
                      <span className="truncate">{getLabel(option)}</span>
                      {detail && <span className="ml-2 shrink-0 truncate text-xs text-muted-foreground">{detail}</span>}
                    </CommandItem>
                  );
                })}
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

type PickerProps<T> = Omit<SearchPickerProps<T>, "search" | "getId" | "getLabel" | "getDetail" | "placeholder"> & { placeholder?: string };

/** Active items from the item master. */
export function ItemPicker(props: PickerProps<InventoryItem>) {
  return (
    <SearchPicker<InventoryItem>
      placeholder="Choose an item"
      {...props}
      search={q => supplyAPI.listItems({ q, active: "true", limit: 30 }).then(page => page.items)}
      getId={item => item._id}
      getLabel={item => itemLabel(item)}
      getDetail={item => item.unit}
    />
  );
}

export function VendorPicker(props: PickerProps<VendorRef>) {
  return (
    <SearchPicker<VendorRef>
      placeholder="Choose a vendor"
      {...props}
      search={q => supplyAPI.vendors(q)}
      getId={vendor => vendor._id}
      getLabel={vendor => vendorLabel(vendor)}
    />
  );
}

export function ProjectPicker(props: PickerProps<ProjectRef>) {
  return (
    <SearchPicker<ProjectRef>
      placeholder="Choose a project"
      {...props}
      search={q => supplyAPI.projects(q)}
      getId={project => project._id}
      getLabel={project => projectLabel(project)}
    />
  );
}

/** Active stores the user may see. */
export function StorePicker(props: PickerProps<InventoryStore>) {
  return (
    <SearchPicker<InventoryStore>
      placeholder="Choose a store"
      {...props}
      search={q => supplyAPI.listStores({ q, active: "true", limit: 50 }).then(page => page.items)}
      getId={store => store._id}
      getLabel={store => storeLabel(store)}
      getDetail={store => store.project?.name}
    />
  );
}

export function UserPicker(props: PickerProps<UserRef>) {
  return (
    <SearchPicker<UserRef>
      placeholder="Choose a user"
      {...props}
      search={q => supplyAPI.users(q)}
      getId={user => user._id}
      getLabel={user => user.name}
      getDetail={user => user.email}
    />
  );
}
