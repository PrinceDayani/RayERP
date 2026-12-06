'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import {
  Activity, AlertTriangle, ArrowDown, ArrowRight, ArrowUp, BarChart3, Bell, Briefcase,
  CalendarClock, CheckCircle2, ClipboardCheck, FileText, PieChart as PieIcon, RefreshCw,
  UserPlus, Users, Wallet
} from 'lucide-react';
import api from '@/lib/api/api';
import { organizationAPI } from '@/lib/api/organizationAPI';
import { useAuth } from '@/contexts/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';

type Range = '7d' | '30d' | '90d' | '1y';
type Health = 'on-track' | 'at-risk' | 'delayed' | 'completed';

interface Kpi { total: number; changePct: number | null; series: number[] }
interface Overview {
  generatedAt: string;
  kpis: { employees: Kpi; projects: Kpi; tasks: Kpi; progress: { average: number; activeProjects: number } };
  finance: { unit: 'day' | 'month'; points: { date: string; revenue: number; expenses: number }[]; totals: { revenue: number; expenses: number } };
  tasks: { total: number; completed: number; inProgress: number; pending: number; overdue: number };
  productivity: { department: string; total: number; completed: number; rate: number }[];
  activeProjects: {
    total: number;
    items: { id: string; name: string; manager: string | null; progress: number; health: Health; deadline: string | null; budget: number; spent: number }[];
  };
  recentActivity: { id: string; action: string; resourceType: string; title: string; user: string | null; at: string }[];
  alerts: { kind: string; title: string; detail: string; href?: string }[];
}

// Fixed hues read well on both themes; neutral chrome comes from the theme tokens.
const COLORS = { red: '#E11D48', violet: '#7C3AED', green: '#10B981', amber: '#F59E0B', blue: '#3B82F6' };
const RANGES: Range[] = ['7d', '30d', '90d', '1y'];
const tooltipStyle = {
  background: 'hsl(var(--popover))',
  border: '1px solid hsl(var(--border))',
  borderRadius: 12,
  color: 'hsl(var(--popover-foreground))',
  fontSize: 12
};

/** ₹12.5L, ₹1.2Cr, ₹48K */
const inrCompact = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(n >= 1e8 ? 0 : 1)}Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(n >= 1e6 ? 0 : 1)}L`;
  if (n >= 1e3) return `₹${Math.round(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
};

const timeAgo = (iso: string) => {
  const minutes = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
};

const fetchOverview = async (range: Range): Promise<Overview> => {
  const response = await api.get('/dashboard/overview', { params: { range } });
  return response.data.data;
};

const card = 'rounded-2xl border border-border bg-card text-card-foreground shadow-sm';

function CardTitle({ icon: Icon, children, action }: { icon: React.ElementType; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 pt-5">
      <div className="flex items-center gap-2">
        <Icon className="h-5 w-5 text-primary" />
        <h3 className="text-base font-semibold">{children}</h3>
      </div>
      {action}
    </div>
  );
}

function Change({ value }: { value: number | null }) {
  if (value === null) return <span className="text-xs text-muted-foreground">no earlier data</span>;
  const up = value >= 0;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-medium ${up ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
      {up ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
      {up ? '+' : ''}{value}%<span className="ml-1 font-normal text-muted-foreground">vs last month</span>
    </span>
  );
}

function KpiCard({ icon: Icon, label, kpi, color }: { icon: React.ElementType; label: string; kpi: Kpi; color: string }) {
  const series = kpi.series.map((value, i) => ({ i, value }));
  const gradientId = `kpi-${label.replace(/\s/g, '')}`;
  return (
    <div className={`${card} flex items-center gap-4 p-5`}>
      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full" style={{ background: `${color}1A`, color }}>
        <Icon className="h-6 w-6" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-3xl font-bold leading-tight">{kpi.total.toLocaleString('en-IN')}</p>
        <Change value={kpi.changePct} />
      </div>
      <div className="h-14 w-24 shrink-0" title="Last 6 months">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={series} margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#${gradientId})`} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ProgressCard({ average, activeProjects }: { average: number; activeProjects: number }) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  return (
    <div className={`${card} flex items-center gap-4 p-5`}>
      <svg width="84" height="84" viewBox="0 0 84 84" className="shrink-0 -rotate-90">
        <circle cx="42" cy="42" r={radius} fill="none" stroke="currentColor" strokeWidth="8" className="text-muted/60" />
        <circle
          cx="42" cy="42" r={radius} fill="none" stroke={COLORS.red} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={circumference} strokeDashoffset={circumference * (1 - average / 100)}
        />
      </svg>
      <div>
        <p className="text-sm text-muted-foreground">Overall Progress</p>
        <p className="text-3xl font-bold leading-tight">{average}%</p>
        <p className="text-xs text-muted-foreground">average of {activeProjects} active projects</p>
      </div>
    </div>
  );
}

const HEALTH: Record<Health, { label: string; className: string; bar: string }> = {
  'on-track': { label: 'On Track', className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30', bar: COLORS.green },
  'at-risk': { label: 'At Risk', className: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30', bar: COLORS.red },
  delayed: { label: 'Delayed', className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30', bar: COLORS.amber },
  completed: { label: 'Completed', className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30', bar: COLORS.green }
};

const ACTIVITY_ICON: Record<string, { icon: React.ElementType; color: string }> = {
  project: { icon: CheckCircle2, color: COLORS.green },
  employee: { icon: UserPlus, color: COLORS.blue },
  user: { icon: UserPlus, color: COLORS.blue },
  task: { icon: ClipboardCheck, color: COLORS.amber },
  file: { icon: FileText, color: COLORS.violet },
  document: { icon: FileText, color: COLORS.violet },
  budget: { icon: Wallet, color: COLORS.green },
  auth: { icon: Users, color: COLORS.blue }
};

const ALERT_ICON: Record<string, { icon: React.ElementType; color: string }> = {
  'project-delayed': { icon: AlertTriangle, color: COLORS.amber },
  leave: { icon: CalendarClock, color: COLORS.blue },
  attendance: { icon: CalendarClock, color: COLORS.violet },
  'tasks-overdue': { icon: ClipboardCheck, color: COLORS.red }
};

export default function OverviewDashboard() {
  const { user } = useAuth();
  const [range, setRange] = useState<Range>('30d');

  const overview = useQuery({
    queryKey: ['dashboard-overview', range],
    queryFn: () => fetchOverview(range),
    refetchInterval: 60_000,
    placeholderData: previous => previous
  });
  const profile = useQuery({ queryKey: ['organization-profile'], queryFn: organizationAPI.getProfile, staleTime: 10 * 60_000 });

  const data = overview.data;
  const firstName = (user?.name || '').split(' ')[0];
  const companyName = profile.data?.companyName;

  const finance = (data?.finance.points || []).map(p => ({
    ...p,
    label: new Date(p.date).toLocaleDateString('en-IN', data?.finance.unit === 'month' ? { month: 'short' } : { day: 'numeric', month: 'short' })
  }));
  const hasFinance = !!data && (data.finance.totals.revenue > 0 || data.finance.totals.expenses > 0);

  const taskSlices = data
    ? [
        { name: 'Completed', value: data.tasks.completed, color: COLORS.green },
        { name: 'In Progress', value: data.tasks.inProgress, color: COLORS.blue },
        { name: 'Pending', value: data.tasks.pending, color: COLORS.amber },
        { name: 'Overdue', value: data.tasks.overdue, color: COLORS.red }
      ]
    : [];
  const barColors = [COLORS.red, COLORS.violet, COLORS.green, COLORS.amber, COLORS.blue];
  const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="border-l-4 border-primary pl-4">
          <h1 className="text-2xl font-bold tracking-tight">Welcome back{firstName ? `, ${firstName}` : ''}!</h1>
          <p className="text-sm text-muted-foreground">
            Here&apos;s what&apos;s happening{companyName ? ` at ${companyName}` : ''} today.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-2 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Live
          </span>
          <button
            type="button"
            onClick={() => overview.refetch()}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${overview.isFetching ? 'animate-spin' : ''}`} />
            {data ? `Updated ${new Date(data.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Refresh'}
          </button>
        </div>
      </div>

      {overview.isError && !data && (
        <div className={`${card} p-6 text-sm text-destructive`}>
          Could not load the dashboard. {(overview.error as any)?.response?.data?.message || 'Check your connection and refresh.'}
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data ? (
          <>
            <KpiCard icon={Users} label="Total Employees" kpi={data.kpis.employees} color={COLORS.red} />
            <KpiCard icon={Briefcase} label="Total Projects" kpi={data.kpis.projects} color={COLORS.violet} />
            <KpiCard icon={ClipboardCheck} label="Total Tasks" kpi={data.kpis.tasks} color={COLORS.green} />
            <ProgressCard average={data.kpis.progress.average} activeProjects={data.kpis.progress.activeProjects} />
          </>
        ) : (
          [...Array(4)].map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
        )}
      </div>

      {/* Charts */}
      <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr_1fr]">
        <div className={card}>
          <CardTitle
            icon={BarChart3}
            action={
              <div className="flex gap-1">
                {RANGES.map(r => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium ${range === r ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                  >
                    {r.toUpperCase()}
                  </button>
                ))}
              </div>
            }
          >
            Revenue vs Expenses
          </CardTitle>
          <div className="flex gap-4 px-5 pt-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.red }} />Invoiced {data ? inrCompact(data.finance.totals.revenue) : ''}</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full" style={{ background: COLORS.violet }} />Expenses {data ? inrCompact(data.finance.totals.expenses) : ''}</span>
          </div>
          <div className="h-64 px-2 pb-4 pt-2 text-muted-foreground">
            {!data ? (
              <Skeleton className="mx-3 h-full rounded-xl" />
            ) : !hasFinance ? (
              <div className="flex h-full items-center justify-center text-sm">No invoices or expenses recorded in this period.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={finance} margin={{ top: 10, right: 16, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={COLORS.red} stopOpacity={0.35} />
                      <stop offset="100%" stopColor={COLORS.red} stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={COLORS.violet} stopOpacity={0.3} />
                      <stop offset="100%" stopColor={COLORS.violet} stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.12} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: 'currentColor', fontSize: 11 }} tickLine={false} axisLine={false} minTickGap={24} />
                  <YAxis tick={{ fill: 'currentColor', fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={inrCompact} width={56} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(value: number, name: string) => [inrCompact(value), name === 'revenue' ? 'Invoiced' : 'Expenses']} />
                  <Area type="monotone" dataKey="revenue" stroke={COLORS.red} strokeWidth={2} fill="url(#revenueFill)" />
                  <Area type="monotone" dataKey="expenses" stroke={COLORS.violet} strokeWidth={2} fill="url(#expenseFill)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className={card}>
          <CardTitle icon={PieIcon}>Task Distribution</CardTitle>
          {!data ? (
            <Skeleton className="m-5 h-56 rounded-xl" />
          ) : (
            <div className="flex flex-col items-center gap-4 p-5 sm:flex-row">
              <div className="relative h-44 w-44 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={taskSlices} dataKey="value" innerRadius="68%" outerRadius="100%" paddingAngle={1} stroke="none" isAnimationActive={false}>
                      {taskSlices.map(s => <Cell key={s.name} fill={s.color} />)}
                    </Pie>
                    <Tooltip contentStyle={tooltipStyle} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="text-3xl font-bold">{data.tasks.total}</span>
                  <span className="text-sm text-muted-foreground">Tasks</span>
                </div>
              </div>
              <ul className="w-full space-y-3 text-sm">
                {taskSlices.map(s => (
                  <li key={s.name} className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ background: s.color }} />{s.name}</span>
                    <span className="font-semibold">{pct(s.value, data.tasks.total)}%</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className={card}>
          <CardTitle icon={Users}>Team Productivity</CardTitle>
          <div className="h-64 px-2 pb-4 pt-2 text-muted-foreground">
            {!data ? (
              <Skeleton className="mx-3 h-full rounded-xl" />
            ) : data.productivity.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm">No tasks assigned yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.productivity} margin={{ top: 24, right: 12, bottom: 0, left: 0 }}>
                  <CartesianGrid stroke="currentColor" strokeOpacity={0.12} vertical={false} />
                  <XAxis dataKey="department" tick={{ fill: 'currentColor', fontSize: 11 }} tickLine={false} axisLine={false} interval={0} />
                  <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={v => `${v}%`} tick={{ fill: 'currentColor', fontSize: 11 }} tickLine={false} axisLine={false} width={40} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    cursor={{ fill: 'currentColor', fillOpacity: 0.06 }}
                    formatter={(_v, _n, item: any) => [`${item.payload.completed} of ${item.payload.total} tasks done`, 'Completed']}
                  />
                  <Bar dataKey="rate" radius={[6, 6, 0, 0]} maxBarSize={56}>
                    {data.productivity.map((d, i) => <Cell key={d.department} fill={barColors[i % barColors.length]} />)}
                    <LabelList dataKey="rate" position="top" formatter={(v: number) => `${v}%`} className="fill-foreground text-xs font-semibold" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Lists */}
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr_0.9fr]">
        <div className={card}>
          <CardTitle
            icon={Briefcase}
            action={<Link href="/dashboard/projects" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">View All <ArrowRight className="h-4 w-4" /></Link>}
          >
            Active Projects{data ? <span className="ml-2 text-sm font-normal text-muted-foreground">{data.activeProjects.total}</span> : null}
          </CardTitle>
          <div className="overflow-x-auto p-2">
            <table className="w-full min-w-[640px] text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="px-3 py-2 font-medium">Project</th>
                  <th className="px-3 py-2 font-medium">Manager</th>
                  <th className="px-3 py-2 font-medium">Progress</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Deadline</th>
                  <th className="px-3 py-2 font-medium">Budget</th>
                </tr>
              </thead>
              <tbody>
                {!data
                  ? [...Array(5)].map((_, i) => (
                      <tr key={i}><td colSpan={6} className="px-3 py-2"><Skeleton className="h-6" /></td></tr>
                    ))
                  : data.activeProjects.items.map(p => (
                      <tr key={p.id} className="border-t border-border/60 hover:bg-muted/40">
                        <td className="px-3 py-2.5 font-semibold">
                          <Link href={`/dashboard/projects/${p.id}`} className="hover:underline">{p.name}</Link>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">{p.manager || '—'}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="w-9 text-right font-medium">{p.progress}%</span>
                            <div className="h-2 w-24 rounded-full bg-muted">
                              <div className="h-2 rounded-full" style={{ width: `${Math.min(100, p.progress)}%`, background: HEALTH[p.health].bar }} />
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-medium ${HEALTH[p.health].className}`}>{HEALTH[p.health].label}</span>
                        </td>
                        <td className="px-3 py-2.5 text-muted-foreground">
                          {p.deadline ? new Date(p.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {p.budget ? <><span className="font-medium">{inrCompact(p.spent)}</span><span className="text-muted-foreground"> / {inrCompact(p.budget)}</span></> : '—'}
                        </td>
                      </tr>
                    ))}
                {data && data.activeProjects.items.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-muted-foreground">No active projects.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className={card}>
          <CardTitle
            icon={Activity}
            action={<Link href="/dashboard/activity" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">View All <ArrowRight className="h-4 w-4" /></Link>}
          >
            Recent Activity
          </CardTitle>
          <ul className="space-y-1 p-3">
            {!data
              ? [...Array(5)].map((_, i) => <li key={i}><Skeleton className="h-10" /></li>)
              : data.recentActivity.map(a => {
                  const meta = ACTIVITY_ICON[a.resourceType] || { icon: Activity, color: COLORS.blue };
                  const Icon = meta.icon;
                  return (
                    <li key={a.id} className="flex items-start gap-3 rounded-xl px-2 py-2 hover:bg-muted/40">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `${meta.color}1A`, color: meta.color }}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{a.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{[a.user, a.action].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(a.at)}</span>
                    </li>
                  );
                })}
            {data && data.recentActivity.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">No recent activity.</li>}
          </ul>
        </div>

        <div className={card}>
          <CardTitle
            icon={Bell}
            action={data && data.alerts.length > 0 ? <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">{data.alerts.length}</span> : undefined}
          >
            Alerts
          </CardTitle>
          <ul className="space-y-1 p-3">
            {!data
              ? [...Array(3)].map((_, i) => <li key={i}><Skeleton className="h-10" /></li>)
              : data.alerts.map((alert, i) => {
                  const meta = ALERT_ICON[alert.kind] || { icon: Bell, color: COLORS.blue };
                  const Icon = meta.icon;
                  const body = (
                    <div className="flex items-start gap-3 rounded-xl px-2 py-2 hover:bg-muted/40">
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full" style={{ background: `${meta.color}1A`, color: meta.color }}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{alert.title}</p>
                        <p className="text-xs text-muted-foreground">{alert.detail}</p>
                      </div>
                    </div>
                  );
                  return <li key={i}>{alert.href ? <Link href={alert.href}>{body}</Link> : body}</li>;
                })}
            {data && data.alerts.length === 0 && <li className="px-2 py-6 text-center text-sm text-muted-foreground">Nothing needs attention.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
