import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Tone = "neutral" | "info" | "warning" | "success" | "danger" | "muted";

const TONES: Record<Tone, string> = {
  neutral: "border-border bg-muted text-foreground",
  info: "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  warning: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  success: "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  danger: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  muted: "border-border bg-transparent text-muted-foreground",
};

const STATUS_TONES: Record<string, Tone> = {
  draft: "neutral",
  pending: "warning",
  submitted: "warning",
  sent: "info",
  quoted: "info",
  in_transit: "info",
  approved: "success",
  awarded: "success",
  posted: "success",
  partially_received: "info",
  received: "success",
  fulfilled: "success",
  closed: "muted",
  rejected: "danger",
  cancelled: "muted",
};

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap font-medium", TONES[STATUS_TONES[status] ?? "neutral"], className)}>
      {label ?? status.replace(/_/g, " ")}
    </Badge>
  );
}

export function ToneBadge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  return (
    <Badge variant="outline" className={cn("whitespace-nowrap font-medium", TONES[tone], className)}>
      {children}
    </Badge>
  );
}
