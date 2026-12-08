import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

// One colour per lifecycle stage, shared by runs, payslips, advances and settlements.
const TONES: Record<string, string> = {
  draft: "bg-muted text-muted-foreground",
  pending: "bg-muted text-muted-foreground",
  computed: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300",
  approved: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  active: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  posted: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300",
  paid: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  closed: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  cancelled: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge variant="outline" className={cn("border-transparent capitalize", TONES[status])}>
      {status}
    </Badge>
  );
}
