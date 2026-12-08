import { Request, Response } from 'express';
import SafetyIncident, { LOST_TIME_CLASSIFICATIONS } from '../../../models/SafetyIncident';
import SafetyManHours from '../manHours/SafetyManHours';
import WorkPermit, { OPEN_PERMIT_STATUSES } from '../permits/WorkPermit';
import Project from '../../../models/Project';
import { projectFilter } from '../../quality/shared/access';
import { badRequest, handle, queryString } from '../../quality/shared/http';
import { appTimezone, zonedTimeToUtc } from '../../../utils/timezoneHelper';

const MANAGE = 'safety.manage';
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MAX_MONTHS = 36;
const DEFAULT_MONTHS = 12;
const LTIFR_BASE = 1_000_000;
const MAX_EXPIRED_LISTED = 50;
const NO_PROJECT = 'none';

const LOST_TIME: readonly string[] = LOST_TIME_CLASSIFICATIONS;

type Month = { year: number; month: number };

const label = ({ year, month }: Month) => `${year}-${String(month).padStart(2, '0')}`;

const shift = ({ year, month }: Month, by: number): Month => {
  const index = year * 12 + (month - 1) + by;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

const span = (from: Month, to: Month) => (to.year - from.year) * 12 + (to.month - from.month) + 1;

const currentMonth = (): Month => {
  const [year, month] = new Intl.DateTimeFormat('en-CA', { timeZone: appTimezone(), year: 'numeric', month: '2-digit' })
    .format(new Date())
    .split('-')
    .map(Number);
  return { year, month };
};

const parseMonth = (value: string | undefined, field: string): Month | undefined => {
  if (!value) return undefined;
  const m = MONTH.exec(value);
  if (!m) throw badRequest(`${field} must be YYYY-MM`);
  return { year: Number(m[1]), month: Number(m[2]) };
};

const ltifr = (lti: number, manHours: number) => (manHours > 0 ? Math.round(((lti * LTIFR_BASE) / manHours) * 100) / 100 : null);

/**
 * Incident frequency per project and month, LTIFR (lost-time injuries x 1,000,000 / man-hours from
 * the man-hours register) and open permits, for the projects in the caller's scope. ?project
 * narrows to one; ?from / ?to are months (YYYY-MM, inclusive), the last 12 months by default.
 * Incidents without a project appear only for callers who see every project.
 */
export const safetySummary = handle('build the safety report', async (req: Request, res: Response) => {
  const to = parseMonth(queryString(req, 'to'), 'to') ?? currentMonth();
  const from = parseMonth(queryString(req, 'from'), 'from') ?? shift(to, -(DEFAULT_MONTHS - 1));
  const months = span(from, to);
  if (months < 1) throw badRequest('from must not be after to');
  if (months > MAX_MONTHS) throw badRequest(`The report covers at most ${MAX_MONTHS} months`);
  const monthLabels = Array.from({ length: months }, (_, i) => label(shift(from, i)));
  const start = zonedTimeToUtc(from.year, from.month, 1);
  const end = zonedTimeToUtc(to.year, to.month + 1, 1);
  const scope = await projectFilter(req.user, MANAGE, queryString(req, 'project'));
  const now = new Date();

  const [incidentGroups, manHours, permitGroups, expiredPermits] = await Promise.all([
    SafetyIncident.aggregate([
      { $match: { ...scope, occurredAt: { $gte: start, $lt: end } } },
      {
        $group: {
          _id: {
            project: '$project',
            month: { $dateToString: { format: '%Y-%m', date: '$occurredAt', timezone: appTimezone() } },
            classification: { $ifNull: ['$classification', 'unclassified'] }
          },
          count: { $sum: 1 },
          lostTimeDays: { $sum: { $ifNull: ['$lostTimeDays', 0] } }
        }
      }
    ]),
    SafetyManHours.find({ ...scope, month: { $gte: monthLabels[0], $lte: monthLabels[months - 1] } })
      .select('project month manHours')
      .lean(),
    WorkPermit.aggregate([
      { $match: { ...scope, status: { $in: OPEN_PERMIT_STATUSES } } },
      {
        $group: {
          _id: { project: '$project', status: '$status' },
          count: { $sum: 1 },
          expired: { $sum: { $cond: [{ $lt: ['$validTo', now] }, 1, 0] } }
        }
      }
    ]),
    WorkPermit.find({ ...scope, status: { $in: OPEN_PERMIT_STATUSES }, validTo: { $lt: now } })
      .select('ptwNumber type location status validTo project')
      .populate({ path: 'project', select: 'name' })
      .sort({ validTo: 1 })
      .limit(MAX_EXPIRED_LISTED)
      .lean()
  ]);

  const projectIds = new Set<string>();
  incidentGroups.forEach(g => g._id.project && projectIds.add(String(g._id.project)));
  manHours.forEach(m => projectIds.add(String(m.project)));
  permitGroups.forEach(g => projectIds.add(String(g._id.project)));
  const projects = await Project.find({ _id: { $in: [...projectIds] } }).select('name').lean();
  const names = new Map(projects.map(p => [String(p._id), p.name as string]));
  const nameOf = (key: string) => (key === NO_PROJECT ? 'No project' : names.get(key) ?? 'Unknown project');

  type Tally = { incidents: number; lti: number; lostTimeDays: number; manHours: number; byClassification: Record<string, number> };
  const tally = (): Tally => ({ incidents: 0, lti: 0, lostTimeDays: 0, manHours: 0, byClassification: {} });
  const overall = tally();
  const byMonth = new Map(monthLabels.map(m => [m, tally()]));
  const byProject = new Map<string, Tally & { months: Record<string, number> }>();
  const projectRow = (key: string) => {
    let row = byProject.get(key);
    if (!row) {
      row = { ...tally(), months: {} };
      byProject.set(key, row);
    }
    return row;
  };

  for (const group of incidentGroups) {
    const key = group._id.project ? String(group._id.project) : NO_PROJECT;
    const month: string = group._id.month;
    const classification: string = group._id.classification;
    const lti = LOST_TIME.includes(classification) ? group.count : 0;
    const row = projectRow(key);
    for (const target of [overall, byMonth.get(month), row]) {
      if (!target) continue;
      target.incidents += group.count;
      target.lti += lti;
      target.lostTimeDays += group.lostTimeDays;
      target.byClassification[classification] = (target.byClassification[classification] ?? 0) + group.count;
    }
    row.months[month] = (row.months[month] ?? 0) + group.count;
  }
  for (const entry of manHours) {
    overall.manHours += entry.manHours;
    const month = byMonth.get(entry.month);
    if (month) month.manHours += entry.manHours;
    projectRow(String(entry.project)).manHours += entry.manHours;
  }

  const permitsByProject = new Map<string, { requested: number; approved: number; active: number; expired: number }>();
  const permitTotals = { requested: 0, approved: 0, active: 0, expired: 0, total: 0 };
  for (const group of permitGroups) {
    const key = String(group._id.project);
    const row = permitsByProject.get(key) ?? { requested: 0, approved: 0, active: 0, expired: 0 };
    const status = group._id.status as 'requested' | 'approved' | 'active';
    row[status] += group.count;
    row.expired += group.expired;
    permitsByProject.set(key, row);
    permitTotals[status] += group.count;
    permitTotals.expired += group.expired;
    permitTotals.total += group.count;
  }

  res.json({
    success: true,
    data: {
      from: monthLabels[0],
      to: monthLabels[months - 1],
      months: monthLabels,
      overall: { ...overall, ltifr: ltifr(overall.lti, overall.manHours) },
      byMonth: monthLabels.map(month => {
        const row = byMonth.get(month)!;
        return { month, ...row, ltifr: ltifr(row.lti, row.manHours) };
      }),
      byProject: [...byProject.entries()]
        .map(([key, row]) => ({ project: key === NO_PROJECT ? null : key, name: nameOf(key), ...row, ltifr: ltifr(row.lti, row.manHours) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      openPermits: {
        ...permitTotals,
        byProject: [...permitsByProject.entries()]
          .map(([key, row]) => ({ project: key, name: nameOf(key), ...row, total: row.requested + row.approved + row.active }))
          .sort((a, b) => b.total - a.total),
        expiredList: expiredPermits
      }
    }
  });
});
