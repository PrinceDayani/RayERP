'use client';

import { useQuery } from '@tanstack/react-query';
import { cn } from '@/lib/utils';

const CHECK_INTERVAL = 60_000;

// Plain fetch: the shared API client would retry for several seconds and treat a failure as a session problem.
const checkHealth = async (): Promise<{ online: boolean; checkedAt: number }> => {
  try {
    const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/api/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    return { online: response.ok, checkedAt: Date.now() };
  } catch {
    // Unreachable is a result here, not an error: the pill reports it.
    return { online: false, checkedAt: Date.now() };
  }
};

/** Live state of the server and its database, from /api/health. */
export default function SystemStatus({ compact }: { compact: boolean }) {
  const { data } = useQuery({ queryKey: ['system-health'], queryFn: checkHealth, refetchInterval: CHECK_INTERVAL });

  const label = !data ? 'Checking systems' : data.online ? 'All Systems Online' : 'System Unavailable';
  const checked = data ? `Last checked: ${new Date(data.checkedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : '';
  const dot = !data ? 'bg-muted-foreground' : data.online ? 'bg-emerald-500' : 'bg-destructive';

  if (compact) {
    return (
      <div role="status" title={`${label}. ${checked}`} className="flex justify-center py-2">
        <span className={cn('h-2.5 w-2.5 rounded-full', dot)} />
        <span className="sr-only">{label}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3',
        data?.online
          ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-500/20 dark:bg-emerald-500/10'
          : 'border-border bg-card'
      )}
    >
      <span className={cn('mt-1 h-2.5 w-2.5 shrink-0 rounded-full', dot)} />
      <div className="min-w-0">
        <p className="text-sm font-semibold">{label}</p>
        {checked && <p className="text-xs text-muted-foreground">{checked}</p>}
      </div>
    </div>
  );
}
