import mongoose, { ClientSession } from 'mongoose';
import Project from '../../models/Project';
import Task from '../../models/Task';
import Attendance from '../hr/attendance/Attendance';
import TimesheetEntry from './TimesheetEntry';
import { TimesheetStatus } from './TimesheetWeek';
import { hasPermission, isAdmin } from '../../utils/effectivePermissions';
import { zonedTimeToUtc } from '../../utils/timezoneHelper';
import { dayKey } from '../organization/workSchedule/scheduleService';
import { Scope, inScope, isApprover, loadViewer, scopeFor } from '../../services/hierarchyService';

export const TIMESHEET_PERMISSIONS = {
  APPROVE: 'timesheets.approve',
  VIEW_ALL: 'timesheets.view_all'
} as const;

// Entries can be written for today and the 31 days before it (server day in APP_TIMEZONE).
export const EDIT_WINDOW_DAYS = 31;
export const EDITABLE_STATUSES: TimesheetStatus[] = ['draft', 'rejected'];
export const CLOSED_PROJECT_STATUSES = ['completed', 'cancelled', 'archived'];

export class TimesheetError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
    this.name = 'TimesheetError';
  }
}

export const validationError = (message: string) => new TimesheetError(400, 'VALIDATION_ERROR', message);
export const weekLocked = () => new TimesheetError(409, 'WEEK_LOCKED', 'This week is submitted or approved and cannot be changed');

const OBJECT_ID = /^[a-f\d]{24}$/i;
export const isId = (value: unknown): value is string => typeof value === 'string' && OBJECT_ID.test(value);

export const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day written YYYY-MM-DD (years 2000-2100). */
export const isDayKey = (value: unknown): value is string => {
  if (typeof value !== 'string') return false;
  const m = value.match(DAY_KEY);
  if (!m) return false;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (y < 2000 || y > 2100) return false;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
};

const keyParts = (key: string) => key.split('-').map(Number) as [number, number, number];

export const shiftDayKey = (key: string, days: number): string => {
  const [y, m, d] = keyParts(key);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** Monday of the week containing the day. */
export const mondayOf = (key: string): string => {
  const [y, m, d] = keyParts(key);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return shiftDayKey(key, -((weekday + 6) % 7));
};

/** The stored form of a day: midnight in APP_TIMEZONE, as attendance days are kept. */
export const storedDay = (key: string): Date => {
  const [y, m, d] = keyParts(key);
  return zonedTimeToUtc(y, m, d);
};

export const todayKey = (): string => dayKey(new Date());

export const editWindow = () => {
  const to = todayKey();
  return { from: shiftDayKey(to, -EDIT_WINDOW_DAYS), to };
};

export const inEditWindow = (key: string): boolean => {
  const { from, to } = editWindow();
  return key >= from && key <= to;
};

/** True when at least one day of the week can still take entries. */
export const weekInEditWindow = (weekStartKey: string): boolean => {
  const { from, to } = editWindow();
  return weekStartKey <= to && shiftDayKey(weekStartKey, 6) >= from;
};

/** Runs [fn] in a MongoDB transaction and returns its result. */
export const inTransaction = async <T>(fn: (session: ClientSession) => Promise<T>): Promise<T> => {
  const session = await mongoose.startSession();
  try {
    let result: T;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result!;
  } finally {
    await session.endSession();
  }
};

export const hasBroadProjectAccess = async (user: any): Promise<boolean> =>
  (await isAdmin(user)) || (await hasPermission(user, 'projects.view_all'));

const projectNotAllowed = () =>
  new TimesheetError(403, 'PROJECT_NOT_ALLOWED', 'You cannot log hours against one of these projects');

/**
 * Throws PROJECT_NOT_ALLOWED unless every project is open (not completed, cancelled or archived)
 * and the user owns, manages or is on it, holds projects.view_all or admin, or has attendance on it.
 */
export const assertProjectsAllowed = async (user: any, employeeId: unknown, projectIds: string[]): Promise<void> => {
  if (projectIds.length === 0) return;
  const projects = await Project.find({ _id: { $in: projectIds } }).select('status owner managers team').lean();
  const byId = new Map(projects.map(p => [String(p._id), p]));
  const uid = String(user._id);
  const viaAttendance: string[] = [];
  let broad: boolean | undefined;

  for (const id of projectIds) {
    const project = byId.get(id);
    if (!project || CLOSED_PROJECT_STATUSES.includes(project.status)) throw projectNotAllowed();
    const member =
      String(project.owner) === uid ||
      (project.managers || []).some(m => String(m) === uid) ||
      (project.team || []).some(m => String(m) === uid);
    if (member) continue;
    if (broad === undefined) broad = await hasBroadProjectAccess(user);
    if (!broad) viaAttendance.push(id);
  }

  if (viaAttendance.length > 0) {
    const attended = new Set(
      (await Attendance.distinct('project', { employee: employeeId, project: { $in: viaAttendance } })).map(String)
    );
    if (viaAttendance.some(id => !attended.has(id))) throw projectNotAllowed();
  }
};

/** Throws VALIDATION_ERROR unless each task exists and belongs to the project it is logged against. */
export const assertTasksBelong = async (pairs: { project: string; task: string }[]): Promise<void> => {
  const ids = [...new Set(pairs.map(p => p.task))];
  if (ids.length === 0) return;
  const tasks = await Task.find({ _id: { $in: ids } }).select('project').lean();
  const projectOf = new Map(tasks.map(t => [String(t._id), t.project ? String(t.project) : null]));
  if (pairs.some(p => projectOf.get(p.task) !== p.project)) {
    throw validationError('Each task must belong to the project it is logged against');
  }
};

/** Hours between check-in and check-out per day key, for attendance that was not rejected. */
const attendedHoursByDay = async (employeeId: unknown, fromKey: string, days: number): Promise<Map<string, number>> => {
  const records = await Attendance.find({
    employee: employeeId,
    date: { $gte: storedDay(fromKey), $lt: storedDay(shiftDayKey(fromKey, days)) },
    approvalStatus: { $ne: 'rejected' }
  })
    .select('date checkIn checkOut')
    .lean();
  const hours = new Map<string, number>();
  for (const record of records) {
    if (!record.checkIn || !record.checkOut) continue;
    const ms = new Date(record.checkOut).getTime() - new Date(record.checkIn).getTime();
    if (ms > 0) hours.set(dayKey(record.date), Math.round((ms / 3_600_000) * 100) / 100);
  }
  return hours;
};

export const projectRef = (project: any, fallbackId?: unknown) =>
  project
    ? { _id: project._id, name: project.name ?? '', code: project.jobNumber ?? null }
    : { _id: fallbackId ?? null, name: '', code: null };

export const personRef = (value: any) =>
  value && typeof value === 'object' && typeof value.name === 'string' ? { _id: value._id, name: value.name } : null;

export const employeeRef = (value: any) =>
  value && typeof value === 'object' && typeof value.firstName === 'string'
    ? { _id: value._id, firstName: value.firstName, lastName: value.lastName ?? '', employeeId: value.employeeId ?? '' }
    : null;

/** The week as the API returns it. A week not yet created reads as an empty draft. */
export const weekView = (week: any, weekStartKey?: string) => ({
  _id: week?._id ?? null,
  weekStart: week ? dayKey(week.weekStart) : weekStartKey,
  status: (week?.status as TimesheetStatus) ?? 'draft',
  totalHours: week?.totalHours ?? 0,
  submittedAt: week?.submittedAt ?? null,
  decidedAt: week?.decidedAt ?? null,
  decidedBy: personRef(week?.decidedBy),
  rejectionReason: week?.rejectionReason ?? null
});

export interface DayView {
  date: string;
  entries: {
    _id: unknown;
    project: { _id: unknown; name: string; code: string | null } | null;
    label: string;
    task: { _id: unknown; title: string } | null;
    hours: number;
    description: string;
  }[];
  loggedHours: number;
  attendedHours: number | null;
  overAttended: boolean;
}

/** One view per day from `fromKey` for `days` days: the user's entries and the employee's attended hours. */
export const dayViews = async (userId: unknown, employeeId: unknown, fromKey: string, days: number): Promise<DayView[]> => {
  const [entries, attended] = await Promise.all([
    TimesheetEntry.find({ user: userId, date: { $gte: storedDay(fromKey), $lt: storedDay(shiftDayKey(fromKey, days)) } })
      .select('date project task hours description')
      .sort({ date: 1, _id: 1 })
      .lean(),
    attendedHoursByDay(employeeId, fromKey, days)
  ]);

  const projectIds = [...new Set(entries.filter(e => e.project).map(e => String(e.project)))];
  const taskIds = [...new Set(entries.filter(e => e.task).map(e => String(e.task)))];
  const [projects, tasks] = await Promise.all([
    projectIds.length
      ? Project.find({ _id: { $in: projectIds } }).setOptions({ includeDeleted: true }).select('name jobNumber').lean()
      : Promise.resolve([]),
    taskIds.length ? Task.find({ _id: { $in: taskIds } }).select('title').lean() : Promise.resolve([])
  ]);
  const projectById = new Map(projects.map(p => [String(p._id), p]));
  const taskById = new Map(tasks.map(t => [String(t._id), t]));

  const byDay = new Map<string, DayView['entries']>();
  for (const entry of entries) {
    const key = dayKey(entry.date);
    const task = entry.task ? taskById.get(String(entry.task)) : undefined;
    const list = byDay.get(key) ?? [];
    list.push({
      _id: entry._id,
      project: entry.project ? projectRef(projectById.get(String(entry.project)), entry.project) : null,
      label: entry.label ?? '',
      task: task ? { _id: task._id, title: task.title } : null,
      hours: entry.hours,
      description: entry.description ?? ''
    });
    byDay.set(key, list);
  }

  return Array.from({ length: days }, (_, i) => {
    const date = shiftDayKey(fromKey, i);
    const dayEntries = byDay.get(date) ?? [];
    const loggedHours = dayEntries.reduce((sum, e) => sum + e.hours, 0);
    const attendedHours = attended.get(date) ?? null;
    return {
      date,
      entries: dayEntries,
      loggedHours,
      attendedHours,
      overAttended: attendedHours !== null && loggedHours > attendedHours + 1
    };
  });
};

export interface ReviewAccess {
  allowed: boolean;
  scope?: Scope;
}

/**
 * Who may review other people's weeks: admins and holders of timesheets.approve see everyone;
 * reviewers in the reporting lines (team leaders, management) see their scope. `scope` is
 * undefined when the access is unrestricted.
 */
export const reviewAccessFor = async (user: any): Promise<ReviewAccess> => {
  if ((await isAdmin(user)) || (await hasPermission(user, TIMESHEET_PERMISSIONS.APPROVE))) return { allowed: true };
  const viewer = await loadViewer(String(user._id));
  if (!(await isApprover(viewer))) return { allowed: false };
  const scope = await scopeFor(viewer);
  return scope.all ? { allowed: true } : { allowed: true, scope };
};

export const canReviewWeek = (access: ReviewAccess, week: { employee: unknown }): boolean =>
  access.allowed && (!access.scope || inScope(access.scope, week.employee));
