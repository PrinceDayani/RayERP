import React, { useId } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { cn } from '@/lib/utils';

export type StatTone = 'red' | 'violet' | 'green' | 'amber';

const TONES: Record<StatTone, { card: string; icon: string; line: string }> = {
  red: { card: 'to-rose-100/70 dark:to-rose-500/10', icon: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300', line: 'text-rose-600 dark:text-rose-400' },
  violet: { card: 'to-violet-100/70 dark:to-violet-500/10', icon: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300', line: 'text-violet-600 dark:text-violet-400' },
  green: { card: 'to-emerald-100/60 dark:to-emerald-500/10', icon: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300', line: 'text-emerald-600 dark:text-emerald-400' },
  amber: { card: 'to-amber-100/70 dark:to-amber-500/10', icon: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300', line: 'text-amber-600 dark:text-amber-400' },
};

const SPARK_WIDTH = 100;
const SPARK_HEIGHT = 48;

function Sparkline({ series, label, className }: { series: number[]; label: string; className?: string }) {
  const gradientId = useId();
  const min = Math.min(...series);
  const span = Math.max(...series) - min;
  const points = series.map((value, i) => ({
    x: (i / (series.length - 1)) * SPARK_WIDTH,
    y: span === 0 ? SPARK_HEIGHT / 2 : SPARK_HEIGHT - 4 - ((value - min) / span) * (SPARK_HEIGHT - 8),
  }));
  const line = points.reduce((path, point, i) => {
    if (i === 0) return `M${point.x},${point.y}`;
    const middle = (points[i - 1].x + point.x) / 2;
    return `${path} C${middle},${points[i - 1].y} ${middle},${point.y} ${point.x},${point.y}`;
  }, '');

  return (
    <svg viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={label} className={className}>
      <title>{label}</title>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.35" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${line} L${SPARK_WIDTH},${SPARK_HEIGHT} L0,${SPARK_HEIGHT} Z`} fill={`url(#${gradientId})`} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/** Growth against a month ago; null means there was nothing to compare with. */
export function StatChange({ value }: { value: number | null }) {
  if (value === null) return <>No earlier data</>;
  const up = value >= 0;
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <span className={cn('inline-flex items-center gap-0.5 font-medium', up ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400')}>
      <Arrow className="h-3 w-3 shrink-0" />
      {up ? '+' : ''}{value}%<span className="ml-1 font-normal text-muted-foreground">vs last month</span>
    </span>
  );
}

interface StatCardProps {
  icon: React.ElementType;
  label: string;
  value: number | string;
  tone: StatTone;
  note?: React.ReactNode;
  /** Real history, oldest first. The chart is left out with fewer than two points. */
  series?: number[];
  /** What the chart shows, for the tooltip and screen readers. */
  seriesLabel?: string;
  /** Replaces the icon, e.g. with a progress ring. */
  figure?: React.ReactNode;
}

export default function StatCard({ icon: Icon, label, value, tone, note, series, seriesLabel, figure }: StatCardProps) {
  const colors = TONES[tone];
  return (
    <div className="h-full rounded-2xl bg-card">
      <div className={cn('flex h-full items-center gap-4 rounded-2xl border border-border/80 bg-gradient-to-br from-transparent p-5 text-card-foreground shadow-sm shadow-primary/5', colors.card)}>
        {figure ?? (
          <span className={cn('flex h-12 w-12 shrink-0 items-center justify-center rounded-full', colors.icon)}>
            <Icon className="h-6 w-6" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-foreground/80">{label}</p>
          <div className="flex items-end justify-between gap-3">
            <p className="text-3xl font-bold leading-tight tracking-tight">{typeof value === 'number' ? value.toLocaleString('en-IN') : value}</p>
            {series && series.length > 1 && (
              <Sparkline series={series} label={seriesLabel ?? label} className={cn('h-10 min-w-0 max-w-28 flex-1', colors.line)} />
            )}
          </div>
          {note && <div className="mt-0.5 text-xs text-muted-foreground">{note}</div>}
        </div>
      </div>
    </div>
  );
}
