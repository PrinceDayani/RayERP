import { NextFunction, Request, Response } from 'express';
import { promises as fs } from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import multer from 'multer';
import sharp from 'sharp';
import AttendancePhotoHash from './AttendancePhotoHash';
import { markPhoto, readMark, sha256 } from './photoMark';
import { HAS_PHOTOS, PHOTO_RETENTION_DAYS, STORED_PHOTO, UPLOAD_ROOT, photosKeptFrom, storePhoto } from './photoStore';
import Attendance, { IAttendance, IAttendanceLocation } from './Attendance';
import Employee from '../employees/Employee';
import Location from '../../organization/locations/Location';
import { ADMIN_ROOM } from '../../../socket/auth.socket';
import {
  Scope,
  Viewer,
  hasFlexibleHours,
  inScope,
  isApprover,
  loadViewer,
  notifyUsers,
  reviewFilter,
  reviewerUserIdsFor,
  scopeFilter,
  scopeFor,
  userIdForEmployee
} from '../../../services/hierarchyService';
import { awayOn } from '../leave/availability';
import { isPayrollLocked, isPayrollLockedForRange } from '../payroll/payrollLock';
import { isAdmin } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { addZonedDays, appTimezone, parseZonedDay, startOfZonedDay, zonedTimeToUtc } from '../../../utils/timezoneHelper';
import { arrivalStatus, dayKey, isHalfDay, resolveRulesForEmployee } from '../../organization/workSchedule/scheduleService';
// Socket will be imported dynamically to avoid circular dependency

// Attendance days are stored as midnight in APP_TIMEZONE. Late and half-day
// follow the employee's timings from the Organization module.

// The single-day view lists every employee, so the default page covers a full office.
const DEFAULT_PAGE_SIZE = 200;
const MAX_PAGE_SIZE = 500;
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_SELF_RANGE_DAYS = 92;
const PENDING_PAGE_SIZE = 50;
// Longest shift a check-out may close: covers night shifts that started before midnight.
const MAX_SHIFT_HOURS = 16;
const MAX_LIST_RANGE_DAYS = 92;
const TEAM_EMPLOYEE_CAP = 500;
const MAX_OFFLINE_AGE_MS = DAY_MS;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const REQUEST_ID = /^[A-Za-z0-9_-]{16,64}$/;
const EARTH_RADIUS_M = 6_371_000;
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;

// Extra site photos a person may add to one day's attendance
const MAX_SITE_PHOTOS = 10;
// Attendance days per page of the photo gallery
const PHOTO_PAGE_DAYS = 40;
const THUMB_SIDE = 360;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The file's own bytes decide its type; the client's declared content type is not trusted.
const PHOTO_TYPES: ((b: Buffer) => boolean)[] = [
  b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  b => b.length > 8 && b.subarray(0, 8).equals(PNG_SIGNATURE),
  b => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'
];

type Parsed<T> = { ok: true; value?: T } | { ok: false; message: string; code?: string };

// Retry key from the field app (Idempotency-Key header, or clientRequestId in the body). A repeat
// with the same key gets the record the first attempt created instead of "Already checked in".
const parseRequestId = (req: Request): Parsed<string> => {
  const raw = req.get('Idempotency-Key') ?? req.body?.clientRequestId;
  if (raw === undefined || raw === null || raw === '') return { ok: true };
  if (typeof raw !== 'string' || !REQUEST_ID.test(raw)) {
    return { ok: false, message: 'Idempotency-Key must be 16-64 letters, digits, dashes or underscores' };
  }
  return { ok: true, value: raw };
};

// Offline entries carry the time the phone recorded them. The phone clock is untrusted, so the
// time must fall within the last 24 hours; such records are flagged and always go to approval.
const parseCapturedAt = (raw: unknown): Parsed<Date> => {
  if (raw === undefined || raw === null) return { ok: true };
  const at = typeof raw === 'string' ? new Date(raw) : null;
  if (!at || isNaN(at.getTime())) return { ok: false, message: 'capturedAt must be an ISO date string' };
  const now = Date.now();
  if (at.getTime() > now + CLOCK_SKEW_MS) {
    return { ok: false, message: 'capturedAt cannot be in the future', code: 'CAPTURED_IN_FUTURE' };
  }
  if (at.getTime() < now - MAX_OFFLINE_AGE_MS) {
    return { ok: false, message: 'Entries older than 24 hours must be sent as a manual attendance request', code: 'CAPTURED_TOO_OLD' };
  }
  return { ok: true, value: new Date(Math.min(at.getTime(), now)) };
};

// [required] is set for self-service marks (the field app always sends its GPS fix); a manager
// marking someone else from the web has no fix to send.
const parseLocation = (raw: unknown, capturedAt: Date, required: boolean): Parsed<IAttendanceLocation> => {
  if (raw === undefined || raw === null) {
    return required ? { ok: false, message: 'location is required to mark your own attendance' } : { ok: true };
  }
  if (typeof raw !== 'object') return { ok: false, message: 'location must be an object' };
  const { lat, lng, accuracy, address, isMocked } = raw as Record<string, unknown>;
  if (typeof lat !== 'number' || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { ok: false, message: 'location.lat must be a number between -90 and 90' };
  }
  if (typeof lng !== 'number' || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    return { ok: false, message: 'location.lng must be a number between -180 and 180' };
  }
  if (accuracy !== undefined && (typeof accuracy !== 'number' || !Number.isFinite(accuracy) || accuracy < 0)) {
    return { ok: false, message: 'location.accuracy must be a non-negative number' };
  }
  if (address !== undefined && typeof address !== 'string') {
    return { ok: false, message: 'location.address must be a string' };
  }
  if (isMocked !== undefined && typeof isMocked !== 'boolean') {
    return { ok: false, message: 'location.isMocked must be a boolean' };
  }
  return {
    ok: true,
    value: {
      lat,
      lng,
      accuracy: typeof accuracy === 'number' ? accuracy : undefined,
      address: typeof address === 'string' ? address.trim().slice(0, 300) || undefined : undefined,
      isMocked: isMocked === true,
      capturedAt
    }
  };
};

type Geofence = { lat: number; lng: number; radiusMeters: number };

const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

// Great-circle (haversine) distance in metres.
const distanceMeters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }): number => {
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

// Employee.workLocation names a Location; a Location may carry geofence { lat, lng, radiusMeters }.
const geofenceFor = async (employeeId: string): Promise<Geofence | null> => {
  const employee = await Employee.findById(employeeId).select('workLocation').lean();
  if (!employee?.workLocation) return null;
  const site = await Location.findOne({ name: employee.workLocation, active: true })
    .select('geofence')
    .lean<{ geofence?: Partial<Geofence> }>();
  const fence = site?.geofence;
  if (
    !fence ||
    typeof fence.lat !== 'number' || !Number.isFinite(fence.lat) ||
    typeof fence.lng !== 'number' || !Number.isFinite(fence.lng) ||
    typeof fence.radiusMeters !== 'number' || !(fence.radiusMeters > 0)
  ) {
    return null;
  }
  return { lat: fence.lat, lng: fence.lng, radiusMeters: fence.radiusMeters };
};

// Marks outside the work location's geofence are flagged for the approver, never refused: every
// self-service mark already waits for approval. A fix counts as outside only when it is beyond the
// radius even after allowing for its own accuracy.
const withGeofence = async (employeeId: string, location: IAttendanceLocation): Promise<IAttendanceLocation> => {
  const fence = await geofenceFor(employeeId);
  if (!fence) return location;
  const distance = Math.round(distanceMeters(location, fence));
  return {
    ...location,
    distanceMeters: distance,
    outsideGeofence: distance - (location.accuracy ?? 0) > fence.radiusMeters
  };
};

// Attendance events go to admins, the employee and, for requests awaiting review, the employee's
// manager; never to every connected client. A failed emit is logged and never fails the request.
const emitAttendance = async (event: string, employeeRef: unknown, payload: unknown, toManager = false) => {
  try {
    const employeeId = (employeeRef as { _id?: unknown } | null)?._id ?? employeeRef;
    const employee = await Employee.findById(employeeId).select('user manager').lean();
    const rooms = [ADMIN_ROOM];
    if (employee?.user) rooms.push(`user-${employee.user}`);
    if (toManager && employee?.manager) {
      const managerUser = await userIdForEmployee(employee.manager);
      if (managerUser) rooms.push(`user-${managerUser}`);
    }
    const { io } = await import('../../../server');
    io.to(rooms).emit(event, payload);
  } catch (error) {
    logger.warn('Attendance socket event not sent', { event, message: (error as Error)?.message });
  }
};

// Location never rides along on socket events.
const broadcastPayload = (attendance: IAttendance) => {
  const payload = attendance.toObject();
  delete payload.checkInLocation;
  delete payload.checkOutLocation;
  return payload;
};

// body.employee lets level>=80 users act for someone else (the permission middleware limits everyone
// else to their own id); without it the caller's own Employee record is used. [self] is true when the
// record is the caller's own. Sends the error response itself.
const resolveEmployeeId = async (req: Request, res: Response): Promise<{ id: string; self: boolean } | null> => {
  const own = await Employee.findOne({ user: req.user._id }).select('_id').lean();
  const requested = req.body?.employee;
  if (requested !== undefined && requested !== null && requested !== '') {
    if (typeof requested !== 'string' || !OBJECT_ID.test(requested)) {
      res.status(400).json({ message: 'Invalid employee id' });
      return null;
    }
    return { id: requested, self: own !== null && String(own._id) === requested };
  }
  if (!own) {
    res.status(403).json({ message: 'Employee record not found' });
    return null;
  }
  return { id: String(own._id), self: true };
};

const isDuplicateKey = (error: unknown) => (error as { code?: number } | null)?.code === 11000;

const savedMark = (employee: string, filter: Record<string, string>) =>
  Attendance.findOne({ employee, ...filter })
    .select('+checkInLocation +checkOutLocation')
    .populate('employee', 'firstName lastName employeeId');

const savedCheckIn = (employee: string, requestId: string) => savedMark(employee, { checkInRequestId: requestId });

const savedCheckOut = (employee: string, requestId: string) => savedMark(employee, { checkOutRequestId: requestId });

const scopeOf = async (req: Request): Promise<Scope> => scopeFor(await loadViewer(String(req.user._id)));

type EmployeeFilter = { ok: true; filter: Record<string, unknown> } | { ok: false; status: number; message: string };

// Turns an optional employee id from the query string into a filter limited to the caller's scope.
// Only a plain id is accepted: an object (e.g. employee[$ne]=x) would become a query operator.
const employeeFilterFor = (scope: Scope, raw: unknown): EmployeeFilter => {
  if (raw === undefined || raw === '') return { ok: true, filter: scopeFilter(scope) };
  if (typeof raw !== 'string' || !OBJECT_ID.test(raw)) return { ok: false, status: 400, message: 'Invalid employee id' };
  if (!inScope(scope, raw)) {
    return { ok: false, status: 403, message: 'You can only view your own or your team\'s attendance' };
  }
  return { ok: true, filter: { employee: raw } };
};

// Office staff follow their Organization timings; site tiers (team members, leaders,
// management) work variable site hours and are never marked late.
const arrivalStatusFor = async (employeeId: string, arrival: Date): Promise<'present' | 'late'> =>
  (await hasFlexibleHours(employeeId)) ? 'present' : arrivalStatus(await resolveRulesForEmployee(employeeId), arrival);

// Midnight in APP_TIMEZONE on the first day of the month after `day`.
const nextMonthStart = (day: Date): Date => {
  const [year, month] = dayKey(day).split('-').map(Number);
  return zonedTimeToUtc(year, month + 1, 1);
};

// Once an employee's payslip for a month is approved, posted or paid, that month's attendance and
// leave stay as they are. When `day` (or any day from `day` to `to`) is in such a month, replies 409
// PAYROLL_LOCKED naming the month and returns true. Leave uses this for its date range.
export const refuseIfPayrollLocked = async (
  res: Response,
  employeeId: mongoose.Types.ObjectId | string,
  day: Date,
  to?: Date
): Promise<boolean> => {
  const locked = to ? await isPayrollLockedForRange(employeeId, day, to) : await isPayrollLocked(employeeId, day);
  if (!locked) return false;
  // A range names its first locked month.
  let month = day;
  while (to && month <= to && !(await isPayrollLocked(employeeId, month))) month = nextMonthStart(month);
  if (to && month > to) month = day;
  const label = month.toLocaleDateString('en-IN', { timeZone: appTimezone(), month: 'long', year: 'numeric' });
  logger.info('Change refused: payroll locked', { employeeId: String(employeeId), month: dayKey(month).slice(0, 7) });
  res.status(409).json({
    success: false,
    code: 'PAYROLL_LOCKED',
    message: `Payroll for ${label} is approved. Ask HR to reopen the pay run to change this.`
  });
  return true;
};

// Add a new endpoint for today's dashboard stats
export const getTodayStats = async (req: Request, res: Response) => {
  try {
    const today = startOfZonedDay();
    const tomorrow = addZonedDays(today, 1);
    const scope = await scopeOf(req);

    // Get today's attendance
    const todayAttendance = await Attendance.find({
      date: { $gte: today, $lt: tomorrow },
      ...scopeFilter(scope)
    })
      .populate('employee', 'firstName lastName employeeId')
      .populate('project', 'name jobNumber');
    
    // Get total active employees
    const totalEmployees = await Employee.countDocuments({
      status: 'active',
      ...(scope.all ? {} : { _id: { $in: scope.employeeIds } })
    });
    
    const stats = {
      totalEmployees,
      presentToday: todayAttendance.filter(a => 
        a.status === 'present' || a.status === 'late' || a.status === 'half-day'
      ).length,
      lateArrivals: todayAttendance.filter(a => a.status === 'late').length,
      totalHours: todayAttendance.reduce((sum, a) => sum + a.totalHours, 0),
      avgHours: todayAttendance.length > 0 ? 
        todayAttendance.reduce((sum, a) => sum + a.totalHours, 0) / todayAttendance.length : 0,
      attendanceRecords: todayAttendance
    };
    
    res.json({ success: true, data: stats });
  } catch (error) {
    logger.error('Error fetching today stats', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching today stats' });
  }
};

export const getAllAttendance = async (req: Request, res: Response) => {
  try {
    const { startDate, endDate, employee } = req.query;
    const filter: any = {};
    
    if (startDate && endDate) {
      const start = parseZonedDay(startDate);
      const end = parseZonedDay(endDate);
      if (!start || !end || end < start) {
        return res.status(400).json({ success: false, message: 'Invalid startDate or endDate' });
      }
      if ((end.getTime() - start.getTime()) / DAY_MS > MAX_LIST_RANGE_DAYS) {
        return res.status(400).json({ success: false, message: `Date range cannot exceed ${MAX_LIST_RANGE_DAYS} days` });
      }
      filter.date = { $gte: start, $lt: addZonedDays(end, 1) };
    } else {
      // Default to today if no date range specified
      const today = startOfZonedDay();
      filter.date = { $gte: today, $lt: addZonedDays(today, 1) };
    }

    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(req.query.limit as string, 10) || DEFAULT_PAGE_SIZE));

    const employeeFilter = employeeFilterFor(await scopeOf(req), employee);
    if (employeeFilter.ok === false) {
      return res.status(employeeFilter.status).json({ success: false, message: employeeFilter.message });
    }
    Object.assign(filter, employeeFilter.filter);

    const { project } = req.query;
    if (project) {
      if (!mongoose.Types.ObjectId.isValid(project as string)) {
        return res.status(400).json({ success: false, message: 'Invalid project id' });
      }
      filter.project = project;
    }

    const [attendance, total] = await Promise.all([
      Attendance.find(filter)
        .populate('employee', 'firstName lastName employeeId')
        .populate('project', 'name jobNumber')
        .sort({ date: -1, checkIn: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Attendance.countDocuments(filter),
    ]);

    res.json({
      success: true,
      data: attendance,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (error) {
    logger.error('Error fetching attendance', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching attendance' });
  }
};

export const getMyAttendance = async (req: Request, res: Response) => {
  try {
    const own = await Employee.findOne({ user: req.user._id }).select('_id').lean();
    if (!own) {
      return res.status(403).json({ success: false, message: 'Employee record not found' });
    }

    const start = parseZonedDay(req.query.startDate);
    const end = parseZonedDay(req.query.endDate);
    if (!start || !end || end < start) {
      return res.status(400).json({ success: false, message: 'startDate and endDate (YYYY-MM-DD) are required' });
    }
    if ((end.getTime() - start.getTime()) / DAY_MS > MAX_SELF_RANGE_DAYS) {
      return res.status(400).json({ success: false, message: `Date range cannot exceed ${MAX_SELF_RANGE_DAYS} days` });
    }

    const records = await Attendance.find({ employee: own._id, date: { $gte: start, $lt: addZonedDays(end, 1) } })
      .select('+checkInLocation +checkOutLocation')
      .sort({ date: -1 })
      .lean();

    res.json({ success: true, data: { records, today: startOfZonedDay() } });
  } catch (error) {
    logger.error('Error fetching own attendance', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching attendance' });
  }
};

// Today's board for reviewers: who has marked (with locations), who is away (approved leave, a
// public holiday or their weekly off) and who is expected but has not marked yet (`missing`).
export const getTeamToday = async (req: Request, res: Response) => {
  try {
    const today = startOfZonedDay();
    const scope = await scopeOf(req);
    const [records, employees] = await Promise.all([
      Attendance.find({ date: { $gte: today, $lt: addZonedDays(today, 1) }, ...scopeFilter(scope) })
        .select('+checkInLocation +checkOutLocation')
        .populate('employee', 'firstName lastName employeeId position')
        .sort({ checkIn: 1 })
        .lean(),
      Employee.find({ status: 'active', ...(scope.all ? {} : { _id: { $in: scope.employeeIds } }) })
        .select('firstName lastName employeeId position workSchedule department departments')
        .sort({ firstName: 1, lastName: 1 })
        .limit(TEAM_EMPLOYEE_CAP)
        .lean()
    ]);

    const marked = new Set(records.map(r => String((r.employee as any)?._id ?? r.employee)));
    const unmarked = employees.filter(e => !marked.has(String(e._id)));
    const away = await awayOn(unmarked, dayKey(today));
    const person = (e: typeof employees[number]) =>
      ({ _id: e._id, firstName: e.firstName, lastName: e.lastName, employeeId: e.employeeId, position: e.position });
    const missing: ReturnType<typeof person>[] = [];
    const onLeave: Array<ReturnType<typeof person> & { leaveType: string; halfDay: string | null }> = [];
    const off: Array<ReturnType<typeof person> & { reason: 'holiday' | 'weekly_off'; holiday: string | null }> = [];
    for (const e of unmarked) {
      const why = away.get(String(e._id));
      if (!why) missing.push(person(e));
      else if (why.kind === 'leave') onLeave.push({ ...person(e), leaveType: why.leaveType, halfDay: why.halfDay ?? null });
      else off.push({ ...person(e), reason: why.kind, holiday: why.kind === 'holiday' ? why.name : null });
    }

    res.json({ success: true, data: { today, records, missing, onLeave, off, totalActive: employees.length } });
  } catch (error) {
    logger.error('Error fetching team attendance for today', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching team attendance' });
  }
};

export const getPendingAttendance = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    // A manager reviews their team, never their own entries nor days they marked or corrected for someone.
    const scope = await scopeOf(req);
    const filter = {
      approvalStatus: 'pending',
      ...reviewFilter(scope),
      ...(scope.selfEmployeeId ? { requestedBy: { $ne: scope.selfEmployeeId } } : {})
    };

    const [records, total] = await Promise.all([
      Attendance.find(filter)
        .select('+checkInLocation +checkOutLocation')
        .populate('employee', 'firstName lastName employeeId')
        .sort({ date: -1, checkIn: -1 })
        .skip((page - 1) * PENDING_PAGE_SIZE)
        .limit(PENDING_PAGE_SIZE)
        .lean(),
      Attendance.countDocuments(filter)
    ]);

    res.json({ success: true, data: records, pagination: { page, limit: PENDING_PAGE_SIZE, total } });
  } catch (error) {
    logger.error('Error fetching pending attendance', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching pending attendance' });
  }
};

export const getAttendanceById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!OBJECT_ID.test(id)) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }
    const attendance = await Attendance.findById(id)
      .populate('employee', 'firstName lastName employeeId')
      .populate('project', 'name jobNumber');

    // Out-of-scope records answer 404 too, so ids of other people's records are not confirmed.
    if (!attendance || !inScope(await scopeOf(req), attendance.employee)) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }

    res.json({ success: true, data: attendance });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching attendance record' });
  }
};

export const checkIn = async (req: Request, res: Response) => {
  try {
    const { project } = req.body;
    if (project && !mongoose.Types.ObjectId.isValid(project)) {
      return res.status(400).json({ message: 'Invalid project id' });
    }
    const requestId = parseRequestId(req);
    if (requestId.ok === false) {
      return res.status(400).json({ message: requestId.message });
    }
    const resolved = await resolveEmployeeId(req, res);
    if (!resolved) return;
    const employee = resolved.id;

    // A retry of a check-in the server already saved (e.g. the reply timed out) succeeds with that record.
    const repeat = requestId.value ? await savedCheckIn(employee, requestId.value) : null;
    if (repeat) {
      return res.json({ message: 'Check-in already recorded', attendance: repeat });
    }

    const captured = parseCapturedAt(req.body?.capturedAt);
    if (captured.ok === false) {
      return res.status(400).json({ message: captured.message, code: captured.code });
    }
    const checkInTime = captured.value ?? new Date();
    const location = parseLocation(req.body?.location, checkInTime, resolved.self);
    if (location.ok === false) {
      return res.status(400).json({ message: location.message });
    }

    const today = startOfZonedDay(checkInTime);
    if (await refuseIfPayrollLocked(res, employee, today)) return;

    const existingAttendance = await Attendance.findOne({
      employee,
      date: today
    });

    if (existingAttendance) {
      return res.status(400).json({ message: 'Already checked in today' });
    }

    const status = await arrivalStatusFor(employee, checkInTime);
    const attendance = new Attendance({
      employee,
      project: project || undefined,
      date: today,
      checkIn: checkInTime,
      checkInLocation: location.value && await withGeofence(employee, location.value),
      capturedOffline: captured.value !== undefined,
      checkInRequestId: requestId.value,
      status,
      totalHours: 0,
      breakTime: 0,
      isManualEntry: true,
      approvalStatus: 'pending',
      requestedBy: employee,
      entrySource: 'manual'
    });

    try {
      await attendance.save();
    } catch (error) {
      // Two copies of the same request raced past the checks above; the first one's record wins.
      const winner = isDuplicateKey(error) && requestId.value ? await savedCheckIn(employee, requestId.value) : null;
      if (winner) return res.json({ message: 'Check-in already recorded', attendance: winner });
      if (isDuplicateKey(error)) return res.status(400).json({ message: 'Already checked in today' });
      throw error;
    }
    await attendance.populate('employee', 'firstName lastName employeeId');
    
    void emitAttendance('attendance:checkin-requested', attendance.employee, broadcastPayload(attendance), true);
    
    res.status(201).json({
      message: 'Check-in request submitted for approval',
      attendance
    });
  } catch (error) {
    logger.error('Check-in error', { message: error.message });
    res.status(400).json({ message: 'Error checking in', error: error.message });
  }
};

export const checkOut = async (req: Request, res: Response) => {
  try {
    const requestId = parseRequestId(req);
    if (requestId.ok === false) {
      return res.status(400).json({ message: requestId.message });
    }
    const resolved = await resolveEmployeeId(req, res);
    if (!resolved) return;
    const employee = resolved.id;

    // A retry of a check-out the server already saved succeeds with that record.
    const repeat = requestId.value ? await savedCheckOut(employee, requestId.value) : null;
    if (repeat) {
      return res.json({ message: 'Check-out already recorded', attendance: repeat });
    }

    const captured = parseCapturedAt(req.body?.capturedAt);
    if (captured.ok === false) {
      return res.status(400).json({ message: captured.message, code: captured.code });
    }
    const checkOutTime = captured.value ?? new Date();
    const location = parseLocation(req.body?.location, checkOutTime, resolved.self);
    if (location.ok === false) {
      return res.status(400).json({ message: location.message });
    }

    const today = startOfZonedDay(checkOutTime);

    let attendance = await Attendance.findOne({
      employee,
      date: today
    }).select('+checkInLocation +checkOutLocation');

    // A shift that began before midnight is still open on the previous day's record
    if (!attendance) {
      attendance = await Attendance.findOne({
        employee,
        checkOut: { $in: [null] },
        checkIn: { $gte: new Date(checkOutTime.getTime() - MAX_SHIFT_HOURS * 60 * 60 * 1000), $lt: checkOutTime }
      }).sort({ checkIn: -1 }).select('+checkInLocation +checkOutLocation');
    }

    if (!attendance) {
      return res.status(404).json({ message: 'No check-in record found for today' });
    }
    if (await refuseIfPayrollLocked(res, employee, attendance.date)) return;
    
    if (attendance.checkOut) {
      return res.status(400).json({ message: 'Already checked out today' });
    }
    if (checkOutTime <= attendance.checkIn) {
      return res.status(400).json({ message: 'Check-out must be after check-in' });
    }

    const totalMilliseconds = checkOutTime.getTime() - attendance.checkIn.getTime();
    const totalHours = totalMilliseconds / (1000 * 60 * 60);
    const breakTimeHours = (attendance.breakTime || 0) / 60;

    attendance.checkOut = checkOutTime;
    attendance.checkOutLocation = location.value && await withGeofence(employee, location.value);
    attendance.checkOutRequestId = requestId.value;
    if (captured.value) attendance.capturedOffline = true;
    attendance.totalHours = Math.max(0, totalHours - breakTimeHours);
    
    if (isHalfDay(await resolveRulesForEmployee(attendance.employee), attendance.totalHours)) {
      attendance.status = 'half-day';
    } else if (attendance.status !== 'late') {
      attendance.status = 'present';
    }
    
    // An app mark needs approval once the day's hours are known. A day already rejected stays
    // rejected; one approved on its check-in goes back for review with the stale decision cleared.
    if (attendance.isManualEntry && attendance.approvalStatus !== 'rejected') {
      attendance.approvalStatus = 'pending';
      attendance.approvedBy = undefined;
      attendance.approvedDate = undefined;
    }
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    
    void emitAttendance('attendance:checkout-requested', attendance.employee, broadcastPayload(attendance), true);
    
    res.json({
      message: attendance.approvalStatus === 'rejected'
        ? 'Checked out; this day was rejected by your approver'
        : attendance.isManualEntry ? 'Check-out request submitted for approval' : 'Checked out successfully',
      attendance
    });
  } catch (error) {
    logger.error('Check-out error', { message: error.message });
    res.status(400).json({ message: 'Error checking out', error: error.message });
  }
};

const photoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PHOTO_MAX_BYTES, files: 1, fields: 2 }
}).single('photo');

// Multipart parser for uploadAttendancePhoto; turns multer's limit errors into 4xx replies.
export const receiveAttendancePhoto = (req: Request, res: Response, next: NextFunction) => {
  photoUpload(req, res, (error: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      return error.code === 'LIMIT_FILE_SIZE'
        ? res.status(413).json({ message: 'Photo must be 5 MB or smaller' })
        : res.status(400).json({ message: `Invalid photo upload: ${error.message}` });
    }
    next(error);
  });
};

// Runs [read] on an uploaded photo; null when the file is not a photo that can be opened.
const readUpload = async <T>(file: Buffer, read: (photo: Buffer) => Promise<T>): Promise<{ value: T } | null> => {
  if (!PHOTO_TYPES.some(matches => matches(file))) return null;
  try {
    return { value: await read(file) };
  } catch (error) {
    logger.warn('Uploaded photo could not be read', { bytes: file.length, message: (error as Error)?.message });
    return null;
  }
};

// Stamped photo for the caller's own check-in or check-out, matched by the Idempotency-Key that
// mark was sent with, so it can follow later from the phone's offline queue. A repeat is a no-op.
export const uploadAttendancePhoto = async (req: Request, res: Response) => {
  try {
    const requestId = parseRequestId(req);
    if (requestId.ok === false) {
      return res.status(400).json({ message: requestId.message });
    }
    if (!requestId.value) {
      return res.status(400).json({ message: 'Idempotency-Key of the check-in or check-out is required' });
    }
    const file = req.file;
    if (!file) {
      return res.status(400).json({ message: 'photo file is required' });
    }

    const own = await Employee.findOne({ user: req.user._id }).select('_id').lean();
    if (!own) {
      return res.status(403).json({ message: 'Employee record not found' });
    }
    const attendance = await Attendance.findOne({
      employee: own._id,
      $or: [{ checkInRequestId: requestId.value }, { checkOutRequestId: requestId.value }]
    }).select('checkInRequestId checkInPhoto checkOutPhoto');
    if (!attendance) {
      return res.status(404).json({ message: 'No check-in or check-out matches this photo' });
    }

    const slot = attendance.checkInRequestId === requestId.value ? 'checkInPhoto' : 'checkOutPhoto';
    if (attendance[slot]) {
      return res.json({ message: 'Photo already uploaded', attendance });
    }

    const marked = await readUpload(file.buffer, markPhoto);
    if (!marked) return res.status(415).json({ message: 'Photo must be a JPEG, PNG or WebP image' });
    const isCheckIn = slot === 'checkInPhoto';
    const { stored, bytes, discard } = await storePhoto(marked.value, isCheckIn ? 'in' : 'out', {
      attendance: attendance._id as mongoose.Types.ObjectId,
      employee: own._id as mongoose.Types.ObjectId,
      kind: isCheckIn ? 'checkin' : 'checkout'
    });
    const updated = await Attendance.findOneAndUpdate(
      { _id: attendance._id, [slot]: { $exists: false } },
      { $set: { [slot]: stored } },
      { new: true }
    ).select('checkInPhoto checkOutPhoto');
    if (!updated) {
      // A concurrent copy of this upload got there first; keep its file.
      await discard();
      return res.json({ message: 'Photo already uploaded', attendance });
    }

    logger.info('Attendance photo stored', { attendanceId: String(attendance._id), slot, bytes });
    res.status(201).json({ message: 'Photo uploaded', attendance: updated });
  } catch (error) {
    logger.error('Attendance photo upload error', { message: (error as Error)?.message });
    res.status(500).json({ message: 'Error uploading photo' });
  }
};

// More site photos for the caller's own check-in/out: Idempotency-Key names the mark, X-Photo-Id
// the photo, so a retried upload is stored once.
export const uploadSitePhoto = async (req: Request, res: Response) => {
  try {
    const markKey = parseRequestId(req);
    if (markKey.ok === false) return res.status(400).json({ message: markKey.message });
    if (!markKey.value) {
      return res.status(400).json({ message: 'Idempotency-Key of the check-in or check-out is required' });
    }
    const photoId = req.get('X-Photo-Id');
    if (typeof photoId !== 'string' || !REQUEST_ID.test(photoId)) {
      return res.status(400).json({ message: 'X-Photo-Id must be 16-64 letters, digits, dashes or underscores' });
    }
    const file = req.file;
    if (!file) return res.status(400).json({ message: 'photo file is required' });

    const own = await Employee.findOne({ user: req.user._id }).select('_id').lean();
    if (!own) return res.status(403).json({ message: 'Employee record not found' });
    const attendance = await Attendance.findOne({
      employee: own._id,
      $or: [{ checkInRequestId: markKey.value }, { checkOutRequestId: markKey.value }]
    }).select('checkInRequestId sitePhotos');
    if (!attendance) return res.status(404).json({ message: 'No check-in or check-out matches this photo' });

    const photos = attendance.sitePhotos || [];
    if (photos.some(p => p.photoId === photoId)) return res.json({ message: 'Photo already uploaded' });
    if (photos.length >= MAX_SITE_PHOTOS) {
      return res.status(409).json({ message: `At most ${MAX_SITE_PHOTOS} extra photos per day`, code: 'SITE_PHOTO_LIMIT' });
    }

    const kind = attendance.checkInRequestId === markKey.value ? 'checkin' : 'checkout';
    const marked = await readUpload(file.buffer, markPhoto);
    if (!marked) return res.status(415).json({ message: 'Photo must be a JPEG, PNG or WebP image' });
    const { stored, bytes, discard } = await storePhoto(marked.value, 'x', {
      attendance: attendance._id as mongoose.Types.ObjectId,
      employee: own._id as mongoose.Types.ObjectId,
      kind,
      photoId
    });
    const updated = await Attendance.updateOne(
      { _id: attendance._id, 'sitePhotos.photoId': { $ne: photoId }, [`sitePhotos.${MAX_SITE_PHOTOS - 1}`]: { $exists: false } },
      { $push: { sitePhotos: { photoId, path: stored, kind, uploadedAt: new Date() } } }
    );
    if (updated.modifiedCount === 0) {
      // A concurrent copy got there first, or the day filled up meanwhile; keep nothing of ours.
      await discard();
      return res.json({ message: 'Photo already uploaded' });
    }
    logger.info('Attendance site photo stored', { attendanceId: String(attendance._id), kind, bytes });
    res.status(201).json({ message: 'Photo uploaded' });
  } catch (error) {
    logger.error('Attendance site photo upload error', { message: (error as Error)?.message });
    res.status(500).json({ message: 'Error uploading photo' });
  }
};

// Whose attendance photos the caller may see: their own, and their team's when they approve attendance.
const photoScopeOf = async (req: Request): Promise<Scope> => {
  const viewer = await loadViewer(String(req.user._id));
  const scope = await scopeFor(viewer);
  if (await isApprover(viewer)) return scope;
  return { all: false, employeeIds: scope.selfEmployeeId ? [scope.selfEmployeeId] : [], selfEmployeeId: scope.selfEmployeeId };
};

// Sends a stored photo; ?size=thumb sends a small copy for galleries.
const sendPhoto = async (req: Request, res: Response, stored: string | undefined) => {
  if (!stored || !STORED_PHOTO.test(stored)) return res.status(404).json({ message: 'Photo not found' });
  const headers = { 'Cache-Control': 'private, no-store' };
  if (req.query.size === 'thumb') {
    let photo: Buffer;
    try {
      photo = await fs.readFile(path.join(UPLOAD_ROOT, stored));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      return res.status(404).json({ message: 'Photo not found' });
    }
    const thumb = await sharp(photo, { failOn: 'none' })
      .resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 72 })
      .toBuffer();
    return res.set(headers).type('jpeg').send(thumb);
  }
  res.sendFile(stored, { root: UPLOAD_ROOT, headers }, error => {
    if (!error) return;
    logger.warn('Attendance photo could not be sent', { code: (error as NodeJS.ErrnoException).code });
    if (!res.headersSent) res.status(404).json({ message: 'Photo not found' });
  });
};

// An extra site photo of the caller or of someone they approve.
export const getSitePhoto = async (req: Request, res: Response) => {
  try {
    const { id, photoId } = req.params;
    if (!OBJECT_ID.test(id) || !REQUEST_ID.test(photoId)) return res.status(404).json({ message: 'Photo not found' });
    const attendance = await Attendance.findById(id).select('employee sitePhotos').lean();
    if (!attendance || !inScope(await photoScopeOf(req), attendance.employee)) {
      return res.status(404).json({ message: 'Photo not found' });
    }
    await sendPhoto(req, res, (attendance.sitePhotos || []).find(p => p.photoId === photoId)?.path);
  } catch (error) {
    logger.error('Attendance site photo read error', { message: (error as Error)?.message });
    res.status(500).json({ message: 'Error reading photo' });
  }
};

// The check-in (kind=checkin) or check-out (kind=checkout) photo of the caller or of someone they approve.
export const getAttendancePhoto = async (req: Request, res: Response) => {
  try {
    const { id, kind } = req.params;
    if (!OBJECT_ID.test(id) || (kind !== 'checkin' && kind !== 'checkout')) {
      return res.status(404).json({ message: 'Photo not found' });
    }
    const attendance = await Attendance.findById(id).select('employee checkInPhoto checkOutPhoto').lean();
    // Out-of-scope records answer 404 too, so ids of other people's records are not confirmed.
    if (!attendance || !inScope(await photoScopeOf(req), attendance.employee)) {
      return res.status(404).json({ message: 'Photo not found' });
    }
    await sendPhoto(req, res, kind === 'checkin' ? attendance.checkInPhoto : attendance.checkOutPhoto);
  } catch (error) {
    logger.error('Attendance photo read error', { message: (error as Error)?.message });
    res.status(500).json({ message: 'Error reading photo' });
  }
};

// The gallery: every photo of the kept days the caller may see, newest day first. ?employee= limits
// it to one person, ?mine=true to the caller.
export const getPhotoGallery = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const scope = await photoScopeOf(req);
    let employee = req.query.employee;
    if (req.query.mine === 'true') {
      if (!scope.selfEmployeeId) return res.status(403).json({ success: false, message: 'Employee record not found' });
      employee = scope.selfEmployeeId;
    }
    const employeeFilter = employeeFilterFor(scope, employee);
    if (employeeFilter.ok === false) {
      return res.status(employeeFilter.status).json({ success: false, message: employeeFilter.message });
    }
    const filter = { date: { $gte: photosKeptFrom() }, ...employeeFilter.filter, ...HAS_PHOTOS };
    const [records, total] = await Promise.all([
      Attendance.find(filter)
        .select('employee date checkIn checkOut checkInPhoto checkOutPhoto sitePhotos')
        .populate('employee', 'firstName lastName employeeId')
        .sort({ date: -1, _id: -1 })
        .skip((page - 1) * PHOTO_PAGE_DAYS)
        .limit(PHOTO_PAGE_DAYS)
        .lean(),
      Attendance.countDocuments(filter)
    ]);

    const data = records.map(record => ({
      attendanceId: record._id,
      employee: record.employee,
      date: record.date,
      photos: [
        ...(record.checkInPhoto ? [{ kind: 'checkin', at: record.checkIn }] : []),
        ...(record.sitePhotos || []).map(p => ({ kind: p.kind, photoId: p.photoId, at: p.uploadedAt })),
        ...(record.checkOutPhoto ? [{ kind: 'checkout', at: record.checkOut }] : [])
      ]
    }));
    res.json({
      success: true,
      data,
      retentionDays: PHOTO_RETENTION_DAYS,
      pagination: { page, limit: PHOTO_PAGE_DAYS, total, pages: Math.ceil(total / PHOTO_PAGE_DAYS) }
    });
  } catch (error) {
    logger.error('Attendance photo gallery error', { message: (error as Error)?.message });
    res.status(500).json({ success: false, message: 'Error fetching photos' });
  }
};

// Reads the hash out of a photo someone sent and says whose it is: 'original' for an untouched copy,
// 'copy' for one that was recompressed or edited, 'unknown' when it carries no mark of ours.
export const checkPhoto = async (req: Request, res: Response) => {
  try {
    const file = req.file;
    if (!file) return res.status(400).json({ success: false, message: 'photo file is required' });
    const read = await readUpload(file.buffer, readMark);
    if (!read) {
      return res.status(415).json({ success: false, message: 'Photo must be a JPEG, PNG or WebP image' });
    }
    const mark = read.value;
    const untouched = await AttendancePhotoHash.findOne({ fileHash: sha256(file.buffer) }).lean();
    const found = untouched ?? (mark ? await AttendancePhotoHash.findOne({ mark }).lean() : null);
    // Someone else's team: say no more than for an unmarked photo.
    if (!found || !inScope(await photoScopeOf(req), found.employee)) {
      return res.json({ success: true, data: { result: 'unknown' } });
    }
    const [employee, attendance] = await Promise.all([
      Employee.findById(found.employee).select('firstName lastName employeeId').lean(),
      Attendance.findById(found.attendance).select('date').lean()
    ]);
    res.json({
      success: true,
      data: {
        result: untouched ? 'original' : 'copy',
        hash: found.hash,
        kind: found.kind,
        uploadedAt: found.createdAt,
        date: attendance?.date,
        employee
      }
    });
  } catch (error) {
    logger.error('Attendance photo check error', { message: (error as Error)?.message });
    res.status(500).json({ success: false, message: 'Error checking photo' });
  }
};

export const getAttendanceStats = async (req: Request, res: Response) => {
  try {
    const { employeeId } = req.query;
    const month = Number(req.query.month);
    const year = Number(req.query.year);
    if (!Number.isInteger(month) || month < 1 || month > 12 || !Number.isInteger(year) || year < 2000 || year > 2100) {
      return res.status(400).json({ success: false, message: 'month (1-12) and year are required' });
    }

    const employeeFilter = employeeFilterFor(await scopeOf(req), employeeId);
    if (employeeFilter.ok === false) {
      return res.status(employeeFilter.status).json({ success: false, message: employeeFilter.message });
    }

    const filter: any = { date: { $gte: zonedTimeToUtc(year, month, 1), $lt: zonedTimeToUtc(year, month + 1, 1) }, ...employeeFilter.filter };

    const attendance = await Attendance.find(filter);

    // Get today's stats for real-time dashboard
    const today = startOfZonedDay();
    const todayFilter: any = { date: { $gte: today, $lt: addZonedDays(today, 1) }, ...employeeFilter.filter };
    const todayAttendance = await Attendance.find(todayFilter);
    
    const stats = {
      // Monthly stats
      totalDays: attendance.length,
      presentDays: attendance.filter(a => a.status === 'present' || a.status === 'late' || a.status === 'half-day').length,
      lateDays: attendance.filter(a => a.status === 'late').length,
      halfDays: attendance.filter(a => a.status === 'half-day').length,
      totalHours: attendance.reduce((sum, a) => sum + a.totalHours, 0),
      averageHours: attendance.length > 0 ? attendance.reduce((sum, a) => sum + a.totalHours, 0) / attendance.length : 0,
      
      // Today's real-time stats
      todayPresent: todayAttendance.filter(a => a.status === 'present' || a.status === 'late' || a.status === 'half-day').length,
      todayLate: todayAttendance.filter(a => a.status === 'late').length,
      todayTotalHours: todayAttendance.reduce((sum, a) => sum + a.totalHours, 0),
      todayAvgHours: todayAttendance.length > 0 ? todayAttendance.reduce((sum, a) => sum + a.totalHours, 0) / todayAttendance.length : 0
    };
    
    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching attendance stats' });
  }
};

export const requestAttendance = async (req: Request, res: Response) => {
  try {
    const { date, status, checkIn, checkOut, notes, project } = req.body;
    const resolved = await resolveEmployeeId(req, res);
    if (!resolved) return;
    const employee = resolved.id;

    if (project && !mongoose.Types.ObjectId.isValid(project)) {
      return res.status(400).json({ message: 'Invalid project id' });
    }

    const attendanceDate = parseZonedDay(date);
    if (!attendanceDate) {
      return res.status(400).json({ message: 'A valid date is required' });
    }
    if (await refuseIfPayrollLocked(res, employee, attendanceDate)) return;

    // Check if attendance already exists
    const existingAttendance = await Attendance.findOne({
      employee,
      date: attendanceDate
    });
    
    if (existingAttendance) {
      // A person may correct their own day when the check-out is missing (forgot to check out) or
      // the day was rejected; the correction goes to approval like any request. Other recorded days
      // are corrected by the team leader.
      const missingCheckOut = !existingAttendance.checkOut;
      const rejected = existingAttendance.approvalStatus === 'rejected';
      if (!resolved.self || (!missingCheckOut && !rejected)) {
        return res.status(409).json({
          message: 'This day is already recorded. Ask your team leader to correct it.',
          code: 'DAY_ALREADY_RECORDED'
        });
      }
      // A missing check-out keeps the GPS check-in; a rejected day takes both requested times
      const correctedIn = missingCheckOut && !rejected ? existingAttendance.checkIn : new Date(checkIn);
      const correctedOut = checkOut ? new Date(checkOut) : undefined;
      if (isNaN(correctedIn.getTime()) || !correctedOut || isNaN(correctedOut.getTime()) || correctedOut <= correctedIn) {
        return res.status(400).json({ message: 'Give a check-out time after the check-in time' });
      }
      existingAttendance.checkIn = correctedIn;
      existingAttendance.checkOut = correctedOut;
      existingAttendance.totalHours = Math.max(0, (correctedOut.getTime() - correctedIn.getTime()) / (1000 * 60 * 60) - (existingAttendance.breakTime || 0) / 60);
      if (rejected && status) existingAttendance.status = status;
      existingAttendance.notes = typeof notes === 'string' ? notes.slice(0, 1000) : existingAttendance.notes;
      existingAttendance.isManualEntry = true;
      existingAttendance.approvalStatus = 'pending';
      existingAttendance.approvedBy = undefined;
      existingAttendance.approvedDate = undefined;
      existingAttendance.rejectionReason = undefined;
      existingAttendance.requestedBy = new mongoose.Types.ObjectId(employee);
      await existingAttendance.save();
      logger.info('Attendance correction requested', { attendanceId: String(existingAttendance._id), missingCheckOut, rejected });
      return res.json({ message: 'Correction sent for approval', attendance: existingAttendance });
    }
    
    const checkInTime = new Date(checkIn);
    const checkOutTime = checkOut ? new Date(checkOut) : undefined;
    
    let calculatedTotalHours = 0;
    if (checkOutTime && checkInTime) {
      const totalMilliseconds = checkOutTime.getTime() - checkInTime.getTime();
      calculatedTotalHours = Math.max(0, totalMilliseconds / (1000 * 60 * 60));
    }
    
    const attendance = new Attendance({
      employee,
      // Site attendance booked against a project feeds that project's actual
      // man-hours; office attendance leaves this unset.
      project: project || undefined,
      date: attendanceDate,
      checkIn: checkInTime,
      checkOut: checkOutTime,
      status,
      notes: notes || '',
      totalHours: calculatedTotalHours,
      breakTime: 0,
      isManualEntry: true,
      approvalStatus: 'pending',
      requestedBy: employee,
      entrySource: 'manual'
    });
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    
    void emitAttendance('attendance:requested', attendance.employee, attendance, true);
    
    res.status(201).json({
      message: 'Attendance request submitted for approval',
      attendance
    });
  } catch (error) {
    logger.error('Error requesting attendance', { message: error.message });
    res.status(400).json({ message: 'Error requesting attendance', error: error.message });
  }
};

export const approveAttendance = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { action, rejectionReason } = req.body;
    if (action !== 'approve' && action !== 'reject') {
      return res.status(400).json({ message: "action must be 'approve' or 'reject'" });
    }

    const scope = await scopeOf(req);
    const attendance = OBJECT_ID.test(id) ? await Attendance.findById(id) : null;
    if (!attendance || !inScope(scope, attendance.employee)) {
      return res.status(404).json({ message: 'Attendance request not found' });
    }
    if (scope.selfEmployeeId && String(attendance.employee) === scope.selfEmployeeId) {
      return res.status(403).json({ message: 'You cannot approve or reject your own attendance' });
    }

    if (attendance.approvalStatus !== 'pending') {
      return res.status(400).json({ message: 'Attendance request already processed' });
    }
    if (await refuseIfPayrollLocked(res, attendance.employee, attendance.date)) return;

    // The approver is always the authenticated caller. Level>=80 users without an Employee record
    // pass requireManagerPermission, so approvedBy stays empty for them rather than blocking approval.
    const approver = await Employee.findOne({ user: req.user._id }).select('_id').lean();
    // A day a reviewer marked or corrected for someone is decided by another reviewer.
    if (approver && attendance.requestedBy && String(attendance.requestedBy) === String(approver._id)) {
      return res.status(403).json({ message: 'You marked or corrected this attendance, so another reviewer must decide it' });
    }

    attendance.approvalStatus = action === 'approve' ? 'approved' : 'rejected';
    attendance.approvedBy = approver?._id;
    attendance.approvedDate = new Date();

    if (action === 'reject') {
      attendance.rejectionReason = typeof rejectionReason === 'string' ? rejectionReason.trim().slice(0, 500) : undefined;
    }
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    await attendance.populate('approvedBy', 'firstName lastName employeeId');
    
    void emitAttendance('attendance:approved', attendance.employee, attendance);

    const employeeUserId = await userIdForEmployee((attendance.employee as any)?._id ?? attendance.employee);
    if (employeeUserId) {
      const day = dayKey(attendance.date);
      await notifyUsers([employeeUserId], {
        type: action === 'approve' ? 'success' : 'warning',
        title: action === 'approve' ? 'Attendance approved' : 'Attendance rejected',
        message: action === 'approve'
          ? `Your attendance for ${day} was approved.`
          : `Your attendance for ${day} was rejected${attendance.rejectionReason ? `: ${attendance.rejectionReason}` : '.'}`,
        metadata: { kind: 'attendance', id: String(attendance._id) }
      });
    }

    res.json({
      message: `Attendance request ${action === 'approve' ? 'approved' : 'rejected'} successfully`,
      attendance
    });
  } catch (error) {
    logger.error('Error approving attendance', { message: error.message });
    res.status(400).json({ message: 'Error processing attendance request', error: error.message });
  }
};

export const syncCardData = async (req: Request, res: Response) => {
  try {
    const { cardId, entryTime, exitTime, employeeId } = req.body;
    if (typeof employeeId !== 'string' || !OBJECT_ID.test(employeeId)) {
      return res.status(400).json({ message: 'A valid employeeId is required' });
    }
    if (cardId !== undefined && typeof cardId !== 'string') {
      return res.status(400).json({ message: 'cardId must be a string' });
    }

    const entryDate = new Date(entryTime);
    if (isNaN(entryDate.getTime())) {
      return res.status(400).json({ message: 'A valid entryTime is required' });
    }
    if (exitTime !== undefined && exitTime !== null) {
      const exitDate = new Date(exitTime);
      if (isNaN(exitDate.getTime()) || exitDate <= entryDate) {
        return res.status(400).json({ message: 'exitTime must be a valid time after entryTime' });
      }
    }
    const attendanceDate = startOfZonedDay(entryDate);
    if (await refuseIfPayrollLocked(res, employeeId, attendanceDate)) return;

    let attendance = await Attendance.findOne({
      employee: employeeId,
      date: attendanceDate
    });

    const status = await arrivalStatusFor(employeeId, entryDate);

    if (attendance) {
      // Update existing with card data
      attendance.cardEntryTime = entryDate;
      attendance.cardExitTime = exitTime ? new Date(exitTime) : undefined;
      attendance.cardId = cardId;
      attendance.entrySource = 'card';
      attendance.approvalStatus = 'auto-approved';
    } else {
      // Create new from card data
      let totalHours = 0;
      if (exitTime) {
        const exitDate = new Date(exitTime);
        totalHours = (exitDate.getTime() - entryDate.getTime()) / (1000 * 60 * 60);
      }
      
      attendance = new Attendance({
        employee: employeeId,
        date: attendanceDate,
        checkIn: entryDate,
        checkOut: exitTime ? new Date(exitTime) : undefined,
        status,
        totalHours: Math.max(0, totalHours),
        breakTime: 0,
        cardEntryTime: entryDate,
        cardExitTime: exitTime ? new Date(exitTime) : undefined,
        cardId,
        entrySource: 'card',
        isManualEntry: false,
        approvalStatus: 'auto-approved'
      });
    }
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    
    void emitAttendance('attendance:card-sync', attendance.employee, attendance);
    
    res.json(attendance);
  } catch (error) {
    logger.error('Error syncing card data', { message: error.message });
    res.status(400).json({ message: 'Error syncing card data', error: error.message });
  }
};

export const markAttendance = requestAttendance; // Alias for backward compatibility

const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'half-day'] as const;
type AttendanceStatus = typeof ATTENDANCE_STATUSES[number];
// How far back a reviewer may mark a day for someone.
const MAX_TEAM_MARK_DAYS = 31;

const isAttendanceStatus = (value: unknown): value is AttendanceStatus =>
  ATTENDANCE_STATUSES.includes(value as AttendanceStatus);

// Why a reviewer marked or corrected someone's day: required, 5-500 characters.
const parseReason = (raw: unknown): string | null => {
  const reason = typeof raw === 'string' ? raw.trim() : '';
  return reason.length >= 5 && reason.length <= 500 ? reason : null;
};

const parseOptionalTime = (raw: unknown): Parsed<Date> => {
  if (raw === undefined || raw === null || raw === '') return { ok: true };
  const at = typeof raw === 'string' ? new Date(raw) : null;
  return at && !isNaN(at.getTime()) ? { ok: true, value: at } : { ok: false, message: 'checkIn and checkOut must be ISO date strings' };
};

// Times a reviewer enters for a day: the check-in on that day, the check-out after it within
// 24 hours, neither in the future. Returns the problem, or null.
const shiftProblem = (day: Date, checkIn: Date, checkOut?: Date): string | null => {
  const latest = Date.now() + CLOCK_SKEW_MS;
  if (dayKey(checkIn) !== dayKey(day)) return 'checkIn must be on the attendance day';
  if (checkIn.getTime() > latest || (checkOut && checkOut.getTime() > latest)) return 'Times cannot be in the future';
  if (checkOut && (checkOut <= checkIn || checkOut.getTime() - checkIn.getTime() > DAY_MS)) {
    return 'checkOut must be after checkIn and within 24 hours of it';
  }
  return null;
};

// The person, and the reviewers above whoever marked or corrected their day (the person's reviewers
// and the marker's own), hear of it; the marker does not. A failed notification never fails the request.
const notifyTeamMark = async (attendance: IAttendance, viewer: Viewer, markerName: string, action: 'marked' | 'corrected') => {
  try {
    const employeeId = String((attendance.employee as any)?._id ?? attendance.employee);
    const [memberUser, memberReviewers, markerReviewers] = await Promise.all([
      userIdForEmployee(employeeId),
      reviewerUserIdsFor(employeeId),
      viewer.employee ? reviewerUserIdsFor(String(viewer.employee._id)) : Promise.resolve([] as string[])
    ]);
    const who = attendance.employee as any;
    const name = [who?.firstName, who?.lastName].filter(Boolean).join(' ') || 'A team member';
    const day = dayKey(attendance.date);
    const metadata = { kind: 'attendance', id: String(attendance._id) };
    await notifyUsers([...memberReviewers, ...markerReviewers].filter(id => id !== viewer.userId && id !== memberUser), {
      type: 'info',
      title: `Attendance ${action} for review`,
      message: `${markerName || 'A reviewer'} ${action} ${name}'s attendance for ${day}: ${attendance.notes ?? ''}`.trim(),
      metadata: { ...metadata, review: true }
    });
    if (memberUser && memberUser !== viewer.userId) {
      await notifyUsers([memberUser], {
        type: 'info',
        title: `Attendance ${action}`,
        message: `Your attendance for ${day} was ${action} by ${markerName || 'your reviewer'} and is waiting for approval.`,
        metadata
      });
    }
  } catch (error) {
    logger.warn('Team attendance notification not sent', { message: (error as Error)?.message });
  }
};

// Reviewers correct a day of someone in their scope. Administrators edit directly. Anyone else gives a
// reason and the corrected day goes back to approval by another reviewer, never the one who changed it.
export const updateAttendance = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, checkIn, checkOut, notes, project } = req.body ?? {};

    const viewer = await loadViewer(String(req.user._id));
    const attendance = OBJECT_ID.test(id) ? await Attendance.findById(id) : null;
    if (!attendance || !inScope(await scopeFor(viewer), attendance.employee)) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }

    const direct = await isAdmin(req.user);
    const reason = parseReason(req.body?.reason);
    if (!direct) {
      if (!viewer.employee) {
        return res.status(403).json({ success: false, message: 'Your account needs an employee record to correct attendance' });
      }
      if (String(attendance.employee) === String(viewer.employee._id)) {
        return res.status(403).json({ success: false, message: 'Your own attendance is corrected by your reviewer. Send a request instead.' });
      }
      if (!reason) {
        return res.status(400).json({ success: false, message: 'Give a reason of 5 to 500 characters' });
      }
    }
    if (status !== undefined && !isAttendanceStatus(status)) {
      return res.status(400).json({ success: false, message: `status must be one of ${ATTENDANCE_STATUSES.join(', ')}` });
    }
    if (project !== undefined && project !== null && project !== '' && (typeof project !== 'string' || !OBJECT_ID.test(project))) {
      return res.status(400).json({ success: false, message: 'Invalid project id' });
    }
    if (notes !== undefined && typeof notes !== 'string') {
      return res.status(400).json({ success: false, message: 'notes must be a string' });
    }
    const inTime = parseOptionalTime(checkIn);
    const outTime = parseOptionalTime(checkOut);
    if (inTime.ok === false || outTime.ok === false) {
      return res.status(400).json({ success: false, message: 'checkIn and checkOut must be ISO date strings' });
    }
    const nextIn = inTime.value ?? attendance.checkIn;
    const nextOut = outTime.value ?? attendance.checkOut;
    const problem = (inTime.value || outTime.value) ? shiftProblem(attendance.date, nextIn, nextOut) : null;
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
    }
    if (await refuseIfPayrollLocked(res, attendance.employee, attendance.date)) return;

    if (status) attendance.status = status;
    attendance.checkIn = nextIn;
    if (nextOut) attendance.checkOut = nextOut;
    if (project !== undefined) attendance.project = project || undefined;
    if (attendance.checkOut) {
      const workedHours = (attendance.checkOut.getTime() - attendance.checkIn.getTime()) / (1000 * 60 * 60);
      attendance.totalHours = Math.max(0, workedHours - (attendance.breakTime || 0) / 60);
    }
    if (direct) {
      if (notes !== undefined) attendance.notes = notes.slice(0, 500);
    } else {
      attendance.notes = reason ?? undefined;
      attendance.isManualEntry = true;
      attendance.approvalStatus = 'pending';
      attendance.requestedBy = viewer.employee!._id as any;
      attendance.approvedBy = undefined;
      attendance.approvedDate = undefined;
      attendance.rejectionReason = undefined;
    }

    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');

    void emitAttendance('attendance:updated', attendance.employee, broadcastPayload(attendance), !direct);
    if (!direct) await notifyTeamMark(attendance, viewer, String((req.user as any).name ?? ''), 'corrected');
    res.json({ success: true, data: attendance });
  } catch (error) {
    logger.error('Error updating attendance', { message: (error as Error)?.message });
    res.status(400).json({ success: false, message: 'Error updating attendance' });
  }
};

// Reviewers mark a day for someone in their scope who cannot mark it themselves (no smartphone, a
// dead phone). It needs a reason, is recorded as requested by the reviewer and waits for approval
// by another reviewer.
export const markForTeamMember = async (req: Request, res: Response) => {
  try {
    const { employee, date, checkIn, checkOut, status, project } = req.body ?? {};
    const viewer = await loadViewer(String(req.user._id));
    if (!viewer.employee) {
      return res.status(403).json({ success: false, message: 'Your account needs an employee record to mark attendance for others' });
    }
    if (typeof employee !== 'string' || !OBJECT_ID.test(employee)) {
      return res.status(400).json({ success: false, message: 'Invalid employee id' });
    }
    if (employee === String(viewer.employee._id) || !inScope(await scopeFor(viewer), employee)) {
      return res.status(403).json({ success: false, message: 'You can mark attendance only for people in your team' });
    }
    const reason = parseReason(req.body?.reason);
    if (!reason) {
      return res.status(400).json({ success: false, message: 'Give a reason of 5 to 500 characters' });
    }
    if (status !== undefined && !isAttendanceStatus(status)) {
      return res.status(400).json({ success: false, message: `status must be one of ${ATTENDANCE_STATUSES.join(', ')}` });
    }
    if (project !== undefined && project !== null && project !== '' && (typeof project !== 'string' || !OBJECT_ID.test(project))) {
      return res.status(400).json({ success: false, message: 'Invalid project id' });
    }
    const day = parseZonedDay(date);
    const today = startOfZonedDay();
    if (!day || day > today || day < addZonedDays(today, -MAX_TEAM_MARK_DAYS)) {
      return res.status(400).json({ success: false, message: `date must be today or one of the last ${MAX_TEAM_MARK_DAYS} days` });
    }
    const inTime = parseOptionalTime(checkIn);
    const outTime = parseOptionalTime(checkOut);
    if (inTime.ok === false || outTime.ok === false || !inTime.value) {
      return res.status(400).json({ success: false, message: 'checkIn is required; checkIn and checkOut must be ISO date strings' });
    }
    const problem = shiftProblem(day, inTime.value, outTime.value);
    if (problem) {
      return res.status(400).json({ success: false, message: problem });
    }
    if (!(await Employee.exists({ _id: employee, status: 'active' }))) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }
    if (await refuseIfPayrollLocked(res, employee, day)) return;
    const existing = await Attendance.findOne({ employee, date: day }).select('_id').lean();
    if (existing) {
      return res.status(409).json({ success: false, message: 'This day is already marked; correct it instead', id: String(existing._id) });
    }

    const totalHours = outTime.value ? Math.max(0, (outTime.value.getTime() - inTime.value.getTime()) / (1000 * 60 * 60)) : 0;
    const computedStatus = status
      ?? (outTime.value && isHalfDay(await resolveRulesForEmployee(employee), totalHours)
        ? 'half-day'
        : await arrivalStatusFor(employee, inTime.value));
    const attendance = new Attendance({
      employee,
      project: project || undefined,
      date: day,
      checkIn: inTime.value,
      checkOut: outTime.value,
      status: computedStatus,
      notes: reason,
      totalHours,
      breakTime: 0,
      isManualEntry: true,
      approvalStatus: 'pending',
      requestedBy: viewer.employee._id,
      entrySource: 'manual'
    });
    try {
      await attendance.save();
    } catch (error) {
      if (isDuplicateKey(error)) {
        return res.status(409).json({ success: false, message: 'This day is already marked; correct it instead' });
      }
      throw error;
    }
    await attendance.populate('employee', 'firstName lastName employeeId');

    void emitAttendance('attendance:requested', attendance.employee, broadcastPayload(attendance), true);
    await notifyTeamMark(attendance, viewer, String((req.user as any).name ?? ''), 'marked');
    logger.info('Attendance marked for a team member', {
      attendanceId: String(attendance._id),
      markedBy: String(viewer.employee._id)
    });
    res.status(201).json({ success: true, message: 'Attendance marked and sent for approval', data: attendance });
  } catch (error) {
    logger.error('Error marking attendance for a team member', { message: (error as Error)?.message });
    res.status(500).json({ success: false, message: 'Error marking attendance' });
  }
};

export const deleteAttendance = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const attendance = OBJECT_ID.test(id) ? await Attendance.findById(id).select('employee date') : null;
    if (!attendance || !inScope(await scopeOf(req), attendance.employee)) {
      return res.status(404).json({ message: 'Attendance record not found' });
    }
    if (await refuseIfPayrollLocked(res, attendance.employee, attendance.date)) return;
    await attendance.deleteOne();
    
    void emitAttendance('attendance:deleted', attendance.employee, { id });
    void emitAttendance('attendance:updated', attendance.employee, { deleted: id });
    res.json({ message: 'Attendance record deleted successfully' });
  } catch (error) {
    logger.error('Error deleting attendance', { message: error.message });
    res.status(400).json({ message: 'Error deleting attendance', error: error.message });
  }
};