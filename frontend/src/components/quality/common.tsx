"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import type { Pagination } from "@/lib/api/qualityAPI";

// Small building blocks shared by the quality and safety screens.

export type Tone = "green" | "red" | "amber" | "blue" | "gray" | "purple";

const TONES: Record<Tone, string> = {
  green: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  red: "border-destructive/30 bg-destructive/10 text-destructive",
  amber: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  blue: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  gray: "border-border bg-muted text-muted-foreground",
  purple: "border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-400",
};

export function Pill({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium", TONES[tone], className)}>
      {children}
    </span>
  );
}

/** A labelled value in a details grid. */
export function Field({ label, children, wide }: { label: string; children?: React.ReactNode; wide?: boolean }) {
  const empty = children === undefined || children === null || children === "" || children === false;
  return (
    <div className={wide ? "sm:col-span-2 lg:col-span-3" : ""}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{empty ? <span className="text-muted-foreground">—</span> : children}</dd>
    </div>
  );
}

export function Pager({ pagination, page, onPage, noun }: { pagination: Pagination | null; page: number; onPage: (page: number) => void; noun: string }) {
  if (!pagination || pagination.total === 0) return null;
  return (
    <div className="flex items-center justify-between pt-3 text-sm text-muted-foreground">
      <span>
        {pagination.total} {noun}{pagination.total === 1 ? "" : "s"} · page {pagination.page} of {Math.max(1, pagination.pages)}
      </span>
      <div className="flex gap-1">
        <Button variant="outline" size="icon" aria-label="Previous page" disabled={page <= 1} onClick={() => onPage(page - 1)}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button variant="outline" size="icon" aria-label="Next page" disabled={page >= pagination.pages} onClick={() => onPage(page + 1)}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/** The value after it has stopped changing for [ms]. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

export interface Section { href: string; label: string; icon: LucideIcon; show?: boolean }

/** Tab-style navigation for a module's pages; a section is active on its own path and below it. */
export function SectionNav({ base, sections }: { base: string; sections: Section[] }) {
  const pathname = usePathname() || "";
  return (
    <nav className="flex gap-1 overflow-x-auto border-b">
      {sections.filter(s => s.show !== false).map(({ href, label, icon: Icon }) => {
        const active = href === base ? pathname === base : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors",
              active ? "border-[#970E2C] text-[#970E2C]" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="h-4 w-4" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ModuleHeader({ icon: Icon, title, description }: { icon: LucideIcon; title: string; description: string }) {
  return (
    <div className="flex items-center gap-3">
      <div className="rounded-lg bg-[#970E2C]/10 p-2">
        <Icon className="h-5 w-5 text-[#970E2C]" />
      </div>
      <div>
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

interface NoteDialogProps {
  open: boolean;
  title: string;
  description?: string;
  label: string;
  confirmLabel: string;
  required?: boolean;
  destructive?: boolean;
  maxLength?: number;
  onClose: () => void;
  /** Runs the action; the dialog closes when it resolves. */
  onConfirm: (note: string) => Promise<unknown>;
}

/** Confirmation with a note or reason: cancelling, closing, approving. */
export function NoteDialog({ open, title, description, label, confirmLabel, required, destructive, maxLength = 1000, onClose, onConfirm }: NoteDialogProps) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (open) setNote(""); }, [open]);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm(note.trim());
      onClose();
    } catch {
      // The caller reports the error; the dialog stays open to retry.
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={next => { if (!next) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="space-y-1.5">
          <Label htmlFor="note-dialog-text">{label}{required ? " *" : ""}</Label>
          <Textarea id="note-dialog-text" rows={3} maxLength={maxLength} value={note} onChange={e => setNote(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Back</Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={busy || (required && !note.trim())}
            onClick={confirm}
            className="gap-2"
          >
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Shown in a layout when the user lacks the module's view permission. */
export function NoAccess({ what }: { what: string }) {
  return <div className="container-responsive py-10 text-center text-sm text-muted-foreground">You do not have access to {what}.</div>;
}
