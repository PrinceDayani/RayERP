"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useDebounce } from "@/hooks/useDebounce";
import { errorMessage, payrollAPI, type PayrollEmployee } from "@/lib/api/hr/payrollAPI";

/** Search-as-you-type employee picker over the payroll employee list. */
export function EmployeePicker({ value, onChange, includeInactive = false, disabled = false }: {
  value: PayrollEmployee | null;
  onChange: (employee: PayrollEmployee | null) => void;
  includeInactive?: boolean;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<PayrollEmployee[]>([]);
  const [loading, setLoading] = useState(false);
  const term = useDebounce(search.trim(), 300);

  useEffect(() => {
    if (value || term.length < 2) {
      setResults([]);
      return;
    }
    let live = true;
    setLoading(true);
    payrollAPI.listEmployees({ search: term, limit: 10, status: includeInactive ? "all" : undefined })
      .then(r => live && setResults(r.data))
      .catch(error => {
        if (!live) return;
        setResults([]);
        toast.error(errorMessage(error, "Could not search employees"));
      })
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [term, value, includeInactive]);

  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
        <div className="min-w-0">
          <p className="truncate font-medium">{value.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {value.employeeId}{value.department ? ` · ${value.department}` : ""}{value.status !== "active" ? ` · ${value.status}` : ""}
          </p>
        </div>
        {!disabled && (
          <Button variant="ghost" size="icon" aria-label="Change employee" onClick={() => { onChange(null); setSearch(""); }}>
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
      <Input
        className="pl-8"
        placeholder="Search by name or employee ID"
        value={search}
        disabled={disabled}
        onChange={e => setSearch(e.target.value)}
      />
      {loading && <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />}
      {term.length >= 2 && !loading && (
        <div className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover shadow-md">
          {results.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">No matching employees.</p>
          ) : results.map(e => (
            <button
              key={e._id}
              type="button"
              className="flex w-full flex-col items-start px-3 py-2 text-left text-sm hover:bg-accent"
              onClick={() => onChange(e)}
            >
              <span className="font-medium">{e.name}</span>
              <span className="text-xs text-muted-foreground">
                {e.employeeId}{e.department ? ` · ${e.department}` : ""}{e.status !== "active" ? ` · ${e.status}` : ""}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
