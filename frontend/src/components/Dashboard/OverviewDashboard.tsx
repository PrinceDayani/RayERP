'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import {
  Activity, AlertTriangle, ArrowRight, BarChart3, ChevronRight, Bell, Briefcase,
  CalendarClock, CheckCircle2, ClipboardCheck, FileText, PieChart as PieIcon, RefreshCw,
  UserPlus, Users, Wallet
} from 'lucide-react';
import api from '@/lib/api/api';
import { organizationAPI } from '@/lib/api/organizationAPI';
import { useAuth } from '@/contexts/AuthContext';
import { Skeleton } from '@/components/ui/skeleton';
import PageHeader from '@/components/PageHeader';
import StatCard, { StatChange } from '@/components/StatCard';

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

const card = 'rounded-2xl border border-border/80 bg-card text-card-foreground shadow-sm shadow-primary/5';
const viewAll = 'inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline dark:text-rose-300';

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

function ProgressRing({ value }: { value: number }) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0 -rotate-90">
      <circle cx="32" cy="32" r={radius} fill="none" stroke="currentColor" strokeWidth="7" className="text-rose-200/70 dark:text-rose-500/20" />
      <circle
        cx="32" cy="32" r={radius} fill="none" stroke={COLORS.red} strokeWidth="7" strokeLinecap="round"
        strokeDasharray={circumference} strokeDashoffset={circumference * (1 - Math.min(100, value) / 100)}
      />
    </svg>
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
  const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

  return (
    <div className="space-y-6 p-2 md:p-4">
      {/* Header */}
      <PageHeader
        title={`Welcome back${firstName ? `, ${firstName}` : ''}!`}
        description={`Here's what's happening${companyName ? ` at ${companyName}` : ''} today.`}
        className="pb-0"
        actions={<>
          <span className="inline-flex items-center gap-2 rounded-full bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white dark:bg-zinc-700">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            Live
          </span>
          <button
            type="button"
            onClick={() => overview.refetch()}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-sm hover:bg-accent"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${overview.isFetching ? 'animate-spin' : ''}`} />
            {data ? `Updated ${new Date(data.generatedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : 'Refresh'}
          </button>
        </>}
      />

      {overview.isError && !data && (
        <div className={`${card} p-6 text-sm text-destructive`}>
          Could not load the dashboard. {(overview.error as any)?.response?.data?.message || 'Check your connection and refresh.'}
        </div>
      )}

      {/* KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data ? (
          <>
            <StatCard icon={Users} tone="red" label="Total Employees" value={data.kpis.employees.total} note={<StatChange value={data.kpis.employees.changePct} />} series={data.kpis.employees.series} seriesLabel="Total employees, last 6 months" />
            <StatCard icon={Briefcase} tone="violet" label="Total Projects" value={data.kpis.projects.total} note={<StatChange value={data.kpis.projects.changePct} />} series={data.kpis.projects.series} seriesLabel="Total projects, last 6 months" />
            <StatCard icon={ClipboardCheck} tone="green" label="Total Tasks" value={data.kpis.tasks.total} note={<StatChange value={data.kpis.tasks.changePct} />} series={data.kpis.tasks.series} seriesLabel="Total tasks, last 6 months" />
            <StatCard icon={Activity} tone="amber" label="Overall Progress" value={`${data.kpis.progress.average}%`} note={`Average of ${data.kpis.progress.activeProjects} active projects`} figure={<ProgressRing value={data.kpis.progress.average} />} />
          </>
        ) : (
          [...Array(4)].map((_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
        )}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className={`${card} bg-gradient-to-b from-rose-100/60 to-transparent to-30% dark:from-rose-500/10`}>
          <CardTitle
            icon={BarChart3}
            action={
              <div className="flex shrink-0 gap-1">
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
              <div className="relative h-44 w-44 shrink-0 xl:h-32 xl:w-32 min-[1700px]:h-44 min-[1700px]:w-44">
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
                    <span className="inline-flex items-center gap-2 whitespace-nowrap"><span className="h-3 w-3 rounded-full" style={{ background: s.color }} />{s.name}</span>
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
                  <defs>
                    <linearGradient id="productivityFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#BE123C" />
                      <stop offset="100%" stopColor="#FB7185" />
                    </linearGradient>
                  </defs>
                  <Bar dataKey="rate" radius={[8, 8, 0, 0]} maxBarSize={44} fill="url(#productivityFill)">
                    <LabelList dataKey="rate" position="top" formatter={(v: number) => `${v}%`} className="fill-foreground text-xs font-semibold" />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Lists */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)_minmax(0,0.9fr)]">
        <div className={card}>
          <CardTitle
            icon={Briefcase}
            action={<Link href="/dashboard/projects" className={viewAll}>View All <ArrowRight className="h-4 w-4" /></Link>}
          >
            Active Projects{data ? <span className="ml-2 text-sm font-normal text-muted-foreground">{data.activeProjects.total}</span> : null}
          </CardTitle>
          <div className="overflow-x-auto p-2">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="text-left text-muted-foreground">
                  <th className="border-b-2 border-primary px-2 py-2 font-semibold text-foreground">Project</th>
                  <th className="px-2 py-2 font-medium">Manager</th>
                  <th className="px-2 py-2 font-medium">Progress</th>
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="px-2 py-2 font-medium">Deadline</th>
                  <th className="px-2 py-2 font-medium">Budget</th>
                </tr>
              </thead>
              <tbody>
                {!data
                  ? [...Array(5)].map((_, i) => (
                      <tr key={i}><td colSpan={6} className="px-2 py-2"><Skeleton className="h-6" /></td></tr>
                    ))
                  : data.activeProjects.items.map(p => (
                      <tr key={p.id} className="border-t border-border/60 hover:bg-muted/40">
                        <td className="px-2 py-2.5 font-semibold">
                          <Link href={`/dashboard/projects/${p.id}`} className="hover:underline">{p.name}</Link>
                        </td>
                        <td className="px-2 py-2.5 text-muted-foreground">{p.manager || '—'}</td>
                        <td className="px-2 py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="w-9 text-right font-medium">{p.progress}%</span>
                            <div className="h-2 w-16 rounded-full bg-muted min-[1700px]:w-24">
                              <div className="h-2 rounded-full" style={{ width: `${Math.min(100, p.progress)}%`, background: HEALTH[p.health].bar }} />
                            </div>
                          </div>
                        </td>
                        <td className="px-2 py-2.5">
                          <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${HEALTH[p.health].className}`}>{HEALTH[p.health].label}</span>
                        </td>
                        <td className="whitespace-nowrap px-2 py-2.5 text-muted-foreground">
                          {p.deadline ? new Date(p.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}
                        </td>
                        <td className="px-2 py-2.5 whitespace-nowrap">
                          {p.budget ? <><span className="font-medium">{inrCompact(p.spent)}</span><span className="text-muted-foreground"> / {inrCompact(p.budget)}</span></> : '—'}
                        </td>
                      </tr>
                    ))}
                {data && data.activeProjects.items.length === 0 && (
                  <tr><td colSpan={6} className="px-2 py-6 text-center text-muted-foreground">No active projects.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className={card}>
          <CardTitle
            icon={Activity}
            action={<Link href="/dashboard/activity" className={viewAll}>View All <ArrowRight className="h-4 w-4" /></Link>}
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
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{alert.title}</p>
                        <p className="text-xs text-muted-foreground">{alert.detail}</p>
                      </div>
                      {alert.href && <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted-foreground" />}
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
