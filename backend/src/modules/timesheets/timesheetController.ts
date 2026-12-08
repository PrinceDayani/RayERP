import { Request, Response } from 'express';
import { Types } from 'mongoose';
import Employee from '../hr/employees/Employee';
import Attendance from '../hr/attendance/Attendance';
import Project from '../../models/Project';
import Task from '../../models/Task';
import User from '../../models/User';
import TimesheetEntry from './TimesheetEntry';
import TimesheetWeek, { TIMESHEET_STATUSES } from './TimesheetWeek';
import { notifyUsers, reviewFilter, reviewerUserIdsFor } from '../../services/hierarchyService';
import { hasPermission, isAdmin } from '../../utils/effectivePermissions';
import { dayKey } from '../organization/workSchedule/scheduleService';
import { logger } from '../../utils/logger';
import {
  CLOSED_PROJECT_STATUSES,
  EDITABLE_STATUSES,
  EDIT_WINDOW_DAYS,
  TIMESHEET_PERMISSIONS,
  TimesheetError,
  assertProjectsAllowed,
  assertTasksBelong,
  canReviewWeek,
  dayViews,
  employeeRef,
  escapeRegex,
  hasBroadProjectAccess,
  inEditWindow,
  inTransaction,
  isDayKey,
  isId,
  mondayOf,
  personRef,
  projectRef,
  reviewAccessFor,
  shiftDayKey,
  storedDay,
  todayKey,
  validationError,
  weekInEditWindow,
  weekLocked,
  weekView
} from './timesheetService';

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
// 24 hours in quarter-hour steps: no valid day needs more entries than this.
const MAX_ENTRIES_PER_DAY = 96;
const MAX_DESCRIPTION = 500;
const MAX_LABEL = 120;
const MAX_REPORT_DAYS = 366;
const OWN_PROJECT_CAP = 100;
const SEARCH_RESULT_CAP = 20;
const MAX_QUERY_LENGTH = 100;
const OPEN_TASK_CAP = 500;
const REQUEST_ID = /^[A-Za-z0-9_-]{16,64}$/;

const DECIDED_BY = { path: 'decidedBy', select: 'name' };
const TEAM_POPULATE = [
  { path: 'user', select: 'name' },
  { path: 'employee', select: 'firstName lastName employeeId' },
  DECIDED_BY
];

const forbidden = (message: string) => new TimesheetError(403, 'FORBIDDEN', message);
const notFound = (message: string) => new TimesheetError(404, 'NOT_FOUND', message);
const notSubmitted = (message: string) => new TimesheetError(409, 'WEEK_NOT_SUBMITTED', message);

const fail = (res: Response, error: any, fallback: string) => {
  if (error instanceof TimesheetError) {
    return res.status(error.status).json({ success: false, message: error.message, code: error.code });
  }
  if (error?.code === 11000) {
    return res.status(409).json({ success: false, message: 'The timesheet changed at the same time. Please try again.', code: 'CONFLICT' });
  }
  logger.error(fallback, { message: error?.message });
  return res.status(500).json({ success: false, message: fallback, code: 'SERVER_ERROR' });
};

const pageParams = (req: Request) => {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const requested = Number.parseInt(String(req.query.limit ?? DEFAULT_PAGE_SIZE), 10) || DEFAULT_PAGE_SIZE;
  const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, requested));
  return { page, limit, skip: (page - 1) * limit };
};

/** The caller's Employee id. Logging hours needs one; reviewers are found through it. */
const ownEmployeeId = async (req: Request): Promise<Types.ObjectId> => {
  const employee = await Employee.findOne({ user: req.user._id }).select('_id').lean();
  if (!employee) {
    throw new TimesheetError(403, 'NO_EMPLOYEE_RECORD', 'Your account has no employee record, so it cannot log timesheets. Ask HR to link one.');
  }
  return employee._id as Types.ObjectId;
};

/** Any YYYY-MM-DD day, normalised to the Monday of its week. */
const weekStartFrom = (value: unknown): string => {
  if (!isDayKey(value)) throw validationError('weekStart must be a date written YYYY-MM-DD');
  return mondayOf(value);
};

// Retry key for submit. A repeat with the same key gets the week back instead of an error.
const requestIdFrom = (req: Request): string | null => {
  const raw = req.get('Idempotency-Key');
  if (raw === undefined || raw === '') return null;
  if (!REQUEST_ID.test(raw)) throw validationError('Idempotency-Key must be 16-64 letters, digits, dashes or underscores');
  return raw;
};

type EntryInput = { project: string | null; label: string; task: string | null; hours: number; description: string };

// Only these fields are taken from each entry; anything else in the body is ignored.
const parseEntries = (raw: unknown): EntryInput[] => {
  if (!Array.isArray(raw)) throw validationError('entries must be an array');
  if (raw.length > MAX_ENTRIES_PER_DAY) throw validationError(`A day can have at most ${MAX_ENTRIES_PER_DAY} entries`);
  return raw.map((item, i) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) {
      throw validationError(`entries[${i}] must be an object`);
    }
    const { project, label, task, hours, description } = item as Record<string, unknown>;
    if (project !== undefined && project !== null && project !== '' && !isId(project)) {
      throw validationError(`entries[${i}].project must be a valid id`);
    }
    if (label !== undefined && label !== null && typeof label !== 'string') {
      throw validationError(`entries[${i}].label must be text`);
    }
    const name = typeof label === 'string' ? label.trim() : '';
    if (name.length > MAX_LABEL) throw validationError(`entries[${i}].label can be at most ${MAX_LABEL} characters`);
    // Each entry says what the hours were for: a project, or a label for work outside one
    if (!isId(project) && !name) throw validationError(`entries[${i}] needs a project or a label`);
    if (task !== undefined && task !== null && task !== '' && !isId(task)) {
      throw validationError(`entries[${i}].task must be a valid id`);
    }
    if (typeof hours !== 'number' || !Number.isFinite(hours) || hours <= 0 || hours > 24 || !Number.isInteger(hours * 4)) {
      throw validationError(`entries[${i}].hours must be more than 0 and at most 24, in steps of 0.25`);
    }
    if (description !== undefined && description !== null && typeof description !== 'string') {
      throw validationError(`entries[${i}].description must be text`);
    }
    const text = typeof description === 'string' ? description.trim() : '';
    if (text.length > MAX_DESCRIPTION) {
      throw validationError(`entries[${i}].description can be at most ${MAX_DESCRIPTION} characters`);
    }
    // A task belongs to a project, so it is kept only with one
    return { project: isId(project) ? project : null, label: name, task: isId(project) && isId(task) ? task : null, hours, description: text };
  });
};

const teamWeekView = (week: any) => ({
  ...weekView(week),
  user: personRef(week.user),
  employee: employeeRef(week.employee)
});

export const getMyWeek = async (req: Request, res: Response) => {
  try {
    const employeeId = await ownEmployeeId(req);
    const raw = req.query.weekStart;
    const weekStartKey = raw === undefined || raw === '' ? mondayOf(todayKey()) : weekStartFrom(raw);
    const [week, days] = await Promise.all([
      TimesheetWeek.findOne({ user: req.user._id, weekStart: storedDay(weekStartKey) }).populate(DECIDED_BY).lean(),
      dayViews(req.user._id, employeeId, weekStartKey, 7)
    ]);
    const editable = (!week || EDITABLE_STATUSES.includes(week.status)) && weekInEditWindow(weekStartKey);
    res.json({ success: true, data: { week: weekView(week, weekStartKey), days, editable } });
  } catch (error) {
    fail(res, error, 'Error loading timesheet');
  }
};

export const putMyDay = async (req: Request, res: Response) => {
  try {
    const employeeId = await ownEmployeeId(req);
    const date = req.params.date;
    if (!isDayKey(date)) throw validationError('date must be written YYYY-MM-DD');
    if (!inEditWindow(date)) {
      throw validationError(`Hours can be logged for today and the ${EDIT_WINDOW_DAYS} days before it`);
    }
    const entries = parseEntries(req.body?.entries);
    if (entries.reduce((sum, e) => sum + e.hours, 0) > 24) {
      throw new TimesheetError(400, 'DAY_OVER_24H', 'A day cannot have more than 24 hours logged');
    }
    await assertProjectsAllowed(req.user, employeeId, [...new Set(entries.flatMap(e => (e.project ? [e.project] : [])))]);
    await assertTasksBelong(entries.flatMap(e => (e.project && e.task ? [{ project: e.project, task: e.task }] : [])));

    const userId = req.user._id;
    const day = storedDay(date);
    const weekStart = storedDay(mondayOf(date));

    // The day's entries and the week's total change together.
    const week = await inTransaction(async session => {
      const existing = await TimesheetWeek.findOne({ user: userId, weekStart }).select('status').session(session).lean();
      if (!existing && entries.length === 0) return null;
      if (existing && !EDITABLE_STATUSES.includes(existing.status)) throw weekLocked();
      const weekId = existing
        ? existing._id
        : (await TimesheetWeek.create([{ user: userId, employee: employeeId, weekStart }], { session }))[0]._id;

      await TimesheetEntry.deleteMany({ user: userId, date: day }, { session });
      if (entries.length > 0) {
        await TimesheetEntry.insertMany(
          entries.map(e => ({
            user: userId,
            employee: employeeId,
            date: day,
            weekStart,
            project: e.project,
            label: e.label,
            task: e.task,
            hours: e.hours,
            description: e.description,
            week: weekId
          })),
          { session }
        );
      }
      const [sum] = await TimesheetEntry.aggregate<{ total: number }>([
        { $match: { week: weekId } },
        { $group: { _id: null, total: { $sum: '$hours' } } }
      ]).session(session);

      // Guarded on status so a submit that lands meanwhile wins and this write is refused.
      const updated = await TimesheetWeek.findOneAndUpdate(
        { _id: weekId, status: { $in: EDITABLE_STATUSES } },
        { $set: { totalHours: sum?.total ?? 0 } },
        { new: true, session }
      ).lean();
      if (!updated) throw weekLocked();
      return updated;
    });

    const [view] = await dayViews(userId, employeeId, date, 1);
    res.json({ success: true, data: { ...view, weekTotal: week?.totalHours ?? 0 } });
  } catch (error) {
    fail(res, error, 'Error saving timesheet day');
  }
};

export const submitMyWeek = async (req: Request, res: Response) => {
  try {
    await ownEmployeeId(req);
    const weekStartKey = weekStartFrom(req.params.weekStart);
    const requestId = requestIdFrom(req);
    const week = await TimesheetWeek.findOne({ user: req.user._id, weekStart: storedDay(weekStartKey) }).lean();
    if (!week || week.totalHours <= 0) throw validationError('Log at least one entry before submitting the week');

    // A retry of a submit that already went through.
    if ((requestId && week.submitRequestId === requestId) || week.status === 'submitted') {
      const current = await TimesheetWeek.findById(week._id).populate(DECIDED_BY).lean();
      return res.json({ success: true, data: weekView(current) });
    }
    if (!EDITABLE_STATUSES.includes(week.status)) throw weekLocked();

    const submitted = await TimesheetWeek.findOneAndUpdate(
      { _id: week._id, status: { $in: EDITABLE_STATUSES }, totalHours: { $gt: 0 } },
      {
        $set: {
          status: 'submitted',
          submittedAt: new Date(),
          submitRequestId: requestId,
          decidedBy: null,
          decidedAt: null,
          rejectionReason: null
        }
      },
      { new: true }
    ).populate(DECIDED_BY).lean();

    if (!submitted) {
      // The week changed between the read and the update; answer from where it is now.
      const current = await TimesheetWeek.findById(week._id).populate(DECIDED_BY).lean();
      if (current?.status === 'submitted') return res.json({ success: true, data: weekView(current) });
      if (!current || current.totalHours <= 0) throw validationError('Log at least one entry before submitting the week');
      throw weekLocked();
    }

    const reviewers = (await reviewerUserIdsFor(String(week.employee))).filter(id => id !== String(req.user._id));
    await notifyUsers(reviewers, {
      type: 'info',
      title: 'Timesheet to review',
      message: `${req.user.name} submitted a timesheet for the week of ${weekStartKey} (${submitted.totalHours} h).`,
      metadata: { kind: 'timesheet', id: String(submitted._id) }
    });

    res.json({ success: true, data: weekView(submitted) });
  } catch (error) {
    fail(res, error, 'Error submitting timesheet');
  }
};

export const recallMyWeek = async (req: Request, res: Response) => {
  try {
    await ownEmployeeId(req);
    const weekStart = storedDay(weekStartFrom(req.params.weekStart));
    const recalled = await TimesheetWeek.findOneAndUpdate(
      { user: req.user._id, weekStart, status: 'submitted' },
      { $set: { status: 'draft', submittedAt: null, submitRequestId: null } },
      { new: true }
    ).populate(DECIDED_BY).lean();
    if (recalled) return res.json({ success: true, data: weekView(recalled) });

    const week = await TimesheetWeek.findOne({ user: req.user._id, weekStart }).select('status').lean();
    if (!week) throw notFound('No timesheet for that week');
    if (week.status === 'approved') throw weekLocked();
    throw notSubmitted('Only a submitted week can be recalled');
  } catch (error) {
    fail(res, error, 'Error recalling timesheet');
  }
};

export const getMyProjects = async (req: Request, res: Response) => {
  try {
    const employeeId = await ownEmployeeId(req);
    const rawQuery = req.query.q;
    if (rawQuery !== undefined && typeof rawQuery !== 'string') throw validationError('q must be text');
    const q = typeof rawQuery === 'string' ? rawQuery.trim() : '';
    if (q.length > MAX_QUERY_LENGTH) throw validationError(`q can be at most ${MAX_QUERY_LENGTH} characters`);
    const pattern = q.length >= 2 ? new RegExp(escapeRegex(q), 'i') : null;
    const matchesQuery = pattern ? [{ $or: [{ name: pattern }, { jobNumber: pattern }] }] : [];

    const userId = req.user._id;
    const open = { status: { $nin: CLOSED_PROJECT_STATUSES } };
    const attended = await Attendance.distinct('project', { employee: employeeId, project: { $ne: null } });

    // The user's own projects first: those they own, manage or are on, and sites they attended.
    const own = await Project.find({
      $and: [
        open,
        { $or: [{ owner: userId }, { managers: userId }, { team: userId }, ...(attended.length ? [{ _id: { $in: attended } }] : [])] },
        ...matchesQuery
      ]
    })
      .select('name jobNumber')
      .sort({ name: 1 })
      .limit(OWN_PROJECT_CAP)
      .lean();

    // With a search, anyone who may log against any open project also gets other matches.
    const others = pattern && (await hasBroadProjectAccess(req.user))
      ? await Project.find({ $and: [open, { _id: { $nin: own.map(p => p._id) } }, ...matchesQuery] })
          .select('name jobNumber')
          .sort({ name: 1 })
          .limit(SEARCH_RESULT_CAP)
          .lean()
      : [];

    const projects = [...own, ...others];
    const tasks = projects.length
      ? await Task.find({ assignedTo: userId, status: { $ne: 'completed' }, project: { $in: projects.map(p => p._id) } })
          .select('title project')
          .sort({ title: 1 })
          .limit(OPEN_TASK_CAP)
          .lean()
      : [];
    const tasksByProject = new Map<string, { _id: unknown; title: string }[]>();
    for (const task of tasks) {
      const key = String(task.project);
      const list = tasksByProject.get(key) ?? [];
      list.push({ _id: task._id, title: task.title });
      tasksByProject.set(key, list);
    }

    res.json({
      success: true,
      data: projects.map(p => ({ ...projectRef(p), tasks: tasksByProject.get(String(p._id)) ?? [] }))
    });
  } catch (error) {
    fail(res, error, 'Error loading projects');
  }
};

export const getMyWeeks = async (req: Request, res: Response) => {
  try {
    await ownEmployeeId(req);
    const { page, limit, skip } = pageParams(req);
    const filter = { user: req.user._id };
    const [weeks, total] = await Promise.all([
      TimesheetWeek.find(filter).populate(DECIDED_BY).sort({ weekStart: -1 }).skip(skip).limit(limit).lean(),
      TimesheetWeek.countDocuments(filter)
    ]);
    res.json({ success: true, data: weeks.map(w => weekView(w)), pagination: { page, limit, total } });
  } catch (error) {
    fail(res, error, 'Error loading timesheet history');
  }
};

export const getTeamWeeks = async (req: Request, res: Response) => {
  try {
    const access = await reviewAccessFor(req.user);
    if (!access.allowed) throw forbidden('Reviewer access required');

    const rawStatus = req.query.status;
    const status = rawStatus === undefined || rawStatus === '' ? 'submitted' : rawStatus;
    if (typeof status !== 'string' || !(TIMESHEET_STATUSES as readonly string[]).includes(status)) {
      throw validationError(`status must be one of ${TIMESHEET_STATUSES.join(', ')}`);
    }
    // A reviewer sees their scope minus themselves: nobody reviews their own week.
    const filter: Record<string, unknown> = {
      status,
      ...(access.scope ? reviewFilter(access.scope) : {}),
      user: { $ne: req.user._id }
    };
    const rawWeekStart = req.query.weekStart;
    if (rawWeekStart !== undefined && rawWeekStart !== '') filter.weekStart = storedDay(weekStartFrom(rawWeekStart));

    const { page, limit, skip } = pageParams(req);
    const [weeks, total] = await Promise.all([
      TimesheetWeek.find(filter).populate(TEAM_POPULATE).sort({ weekStart: -1, submittedAt: 1 }).skip(skip).limit(limit).lean(),
      TimesheetWeek.countDocuments(filter)
    ]);
    res.json({ success: true, data: weeks.map(teamWeekView), pagination: { page, limit, total } });
  } catch (error) {
    fail(res, error, 'Error loading team timesheets');
  }
};

export const getTeamWeek = async (req: Request, res: Response) => {
  try {
    const access = await reviewAccessFor(req.user);
    if (!access.allowed) throw forbidden('Reviewer access required');
    const week = isId(req.params.id) ? await TimesheetWeek.findById(req.params.id).lean() : null;
    // Weeks outside the reviewer's scope answer 404 too, so their ids are not confirmed.
    if (!week || !canReviewWeek(access, week)) throw notFound('Timesheet not found');

    const days = await dayViews(week.user, week.employee, dayKey(week.weekStart), 7);
    const populated = await TimesheetWeek.populate(week, TEAM_POPULATE);
    res.json({ success: true, data: { week: teamWeekView(populated), days, editable: false } });
  } catch (error) {
    fail(res, error, 'Error loading timesheet');
  }
};

export const decideTeamWeek = async (req: Request, res: Response) => {
  try {
    const access = await reviewAccessFor(req.user);
    if (!access.allowed) throw forbidden('Reviewer access required');

    const { action, reason } = req.body ?? {};
    if (action !== 'approve' && action !== 'reject') throw validationError("action must be 'approve' or 'reject'");
    let rejectionReason: string | null = null;
    if (action === 'reject') {
      const text = typeof reason === 'string' ? reason.trim() : '';
      if (text.length < 3 || text.length > 500) throw validationError('A rejection reason of 3 to 500 characters is required');
      rejectionReason = text;
    }

    const week = isId(req.params.id)
      ? await TimesheetWeek.findById(req.params.id).select('user employee weekStart').lean()
      : null;
    if (!week || !canReviewWeek(access, week)) throw notFound('Timesheet not found');
    if (String(week.user) === String(req.user._id)) throw forbidden('You cannot approve or reject your own timesheet');

    // Guarded on status: a recall or another reviewer's decision that lands first wins.
    const decided = await TimesheetWeek.findOneAndUpdate(
      { _id: week._id, status: 'submitted' },
      {
        $set: {
          status: action === 'approve' ? 'approved' : 'rejected',
          decidedBy: req.user._id,
          decidedAt: new Date(),
          rejectionReason
        }
      },
      { new: true }
    ).populate(DECIDED_BY).lean();
    if (!decided) {
      const current = await TimesheetWeek.findById(week._id).select('status').lean();
      if (current?.status === 'approved') throw weekLocked();
      throw notSubmitted('Only a submitted week can be approved or rejected');
    }

    const weekStartKey = dayKey(week.weekStart);
    await notifyUsers([String(week.user)], {
      type: action === 'approve' ? 'success' : 'warning',
      title: action === 'approve' ? 'Timesheet approved' : 'Timesheet rejected',
      message: action === 'approve'
        ? `Your timesheet for the week of ${weekStartKey} was approved.`
        : `Your timesheet for the week of ${weekStartKey} was rejected: ${rejectionReason}`,
      metadata: { kind: 'timesheet', id: String(decided._id) }
    });

    res.json({ success: true, data: weekView(decided) });
  } catch (error) {
    fail(res, error, 'Error deciding timesheet');
  }
};

export const getProjectReport = async (req: Request, res: Response) => {
  try {
    const { from, to, project } = req.query;
    if (!isDayKey(from) || !isDayKey(to)) throw validationError('from and to must be dates written YYYY-MM-DD');
    if (to < from) throw validationError('to cannot be before from');
    if (to > shiftDayKey(from, MAX_REPORT_DAYS - 1)) throw validationError(`The range can cover at most ${MAX_REPORT_DAYS} days`);
    if (project !== undefined && project !== '' && !isId(project)) throw validationError('project must be a valid id');
    const requested = isId(project) ? project : undefined;

    let projectMatch: unknown;
    const broad = (await isAdmin(req.user)) || (await hasPermission(req.user, TIMESHEET_PERMISSIONS.VIEW_ALL));
    if (broad) {
      projectMatch = requested ? new Types.ObjectId(requested) : undefined;
    } else {
      // Project owners and managers see their own projects only.
      const userId = req.user._id;
      const led: Types.ObjectId[] = await Project.find({ $or: [{ owner: userId }, { managers: userId }] }).distinct('_id');
      if (led.length === 0) throw forbidden('Timesheet reports are for project owners and managers, or timesheets.view_all');
      if (requested) {
        if (!led.some(id => String(id) === requested)) throw forbidden('You can only report on projects you own or manage');
        projectMatch = new Types.ObjectId(requested);
      } else {
        projectMatch = { $in: led };
      }
    }

    // Approved weeks only.
    const rows = await TimesheetEntry.aggregate<{
      _id: Types.ObjectId;
      totalHours: number;
      people: { user: Types.ObjectId; hours: number }[];
    }>([
      {
        $match: {
          date: { $gte: storedDay(from), $lt: storedDay(shiftDayKey(to, 1)) },
          // Hours logged under a label only have no project to report under
          project: projectMatch ?? { $ne: null }
        }
      },
      { $lookup: { from: TimesheetWeek.collection.name, localField: 'week', foreignField: '_id', as: 'timesheetWeek' } },
      { $match: { 'timesheetWeek.status': 'approved' } },
      { $group: { _id: { project: '$project', user: '$user' }, hours: { $sum: '$hours' } } },
      { $group: { _id: '$_id.project', totalHours: { $sum: '$hours' }, people: { $push: { user: '$_id.user', hours: '$hours' } } } },
      { $sort: { totalHours: -1 } }
    ]);

    const userIds = [...new Set(rows.flatMap(r => r.people.map(p => String(p.user))))];
    const [projects, users] = await Promise.all([
      rows.length
        ? Project.find({ _id: { $in: rows.map(r => r._id) } }).setOptions({ includeDeleted: true }).select('name jobNumber').lean()
        : Promise.resolve([]),
      userIds.length ? User.find({ _id: { $in: userIds } }).select('name').lean() : Promise.resolve([])
    ]);
    const projectById = new Map(projects.map(p => [String(p._id), p]));
    const nameByUser = new Map(users.map(u => [String(u._id), u.name]));

    res.json({
      success: true,
      data: rows.map(row => ({
        project: projectRef(projectById.get(String(row._id)), row._id),
        totalHours: row.totalHours,
        people: row.people
          .sort((a, b) => b.hours - a.hours)
          .map(p => ({ user: { _id: p.user, name: nameByUser.get(String(p.user)) ?? '' }, hours: p.hours }))
      }))
    });
  } catch (error) {
    fail(res, error, 'Error building timesheet report');
  }
};
