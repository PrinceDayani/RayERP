import { Request, Response } from 'express';
import mongoose from 'mongoose';
import Attendance, { IAttendance, IAttendanceLocation } from './Attendance';
import Employee from '../employees/Employee';
import {
  Scope,
  hasFlexibleHours,
  inScope,
  loadViewer,
  notifyUsers,
  reviewFilter,
  scopeFilter,
  scopeFor,
  userIdForEmployee
} from '../../../services/hierarchyService';
import { logger } from '../../../utils/logger';
import { addZonedDays, parseZonedDay, startOfZonedDay, zonedTimeToUtc } from '../../../utils/timezoneHelper';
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
const MAX_LIST_RANGE_DAYS = 92;
const TEAM_EMPLOYEE_CAP = 500;
const MAX_OFFLINE_AGE_MS = DAY_MS;
const CLOCK_SKEW_MS = 5 * 60 * 1000;
const OBJECT_ID = /^[a-f\d]{24}$/i;

type Parsed<T> = { ok: true; value?: T } | { ok: false; message: string };

// Offline entries carry the time the phone recorded them. The phone clock is untrusted, so the
// time must fall within the last 24 hours; such records are flagged and always go to approval.
const parseCapturedAt = (raw: unknown): Parsed<Date> => {
  if (raw === undefined || raw === null) return { ok: true };
  const at = typeof raw === 'string' ? new Date(raw) : null;
  if (!at || isNaN(at.getTime())) return { ok: false, message: 'capturedAt must be an ISO date string' };
  const now = Date.now();
  if (at.getTime() > now + CLOCK_SKEW_MS) return { ok: false, message: 'capturedAt cannot be in the future' };
  if (at.getTime() < now - MAX_OFFLINE_AGE_MS) {
    return { ok: false, message: 'Entries older than 24 hours must be sent as a manual attendance request' };
  }
  return { ok: true, value: new Date(Math.min(at.getTime(), now)) };
};

const parseLocation = (raw: unknown, capturedAt: Date): Parsed<IAttendanceLocation> => {
  if (raw === undefined || raw === null) return { ok: true };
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

// Socket events are broadcast to every connected client, so location never rides along.
const broadcastPayload = (attendance: IAttendance) => {
  const payload = attendance.toObject();
  delete payload.checkInLocation;
  delete payload.checkOutLocation;
  return payload;
};

// body.employee lets level>=80 users act for someone else (the permission middleware limits everyone
// else to their own id); without it the caller's own Employee record is used. Sends the error response itself.
const resolveEmployeeId = async (req: Request, res: Response): Promise<string | null> => {
  const requested = req.body?.employee;
  if (requested !== undefined && requested !== null && requested !== '') {
    if (typeof requested !== 'string' || !OBJECT_ID.test(requested)) {
      res.status(400).json({ message: 'Invalid employee id' });
      return null;
    }
    return requested;
  }
  const own = await Employee.findOne({ user: req.user._id }).select('_id').lean();
  if (!own) {
    res.status(403).json({ message: 'Employee record not found' });
    return null;
  }
  return String(own._id);
};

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
        .select('firstName lastName employeeId position')
        .sort({ firstName: 1, lastName: 1 })
        .limit(TEAM_EMPLOYEE_CAP)
        .lean()
    ]);

    const marked = new Set(records.map(r => String((r.employee as any)?._id ?? r.employee)));
    const missing = employees.filter(e => !marked.has(String(e._id)));

    res.json({ success: true, data: { today, records, missing, totalActive: employees.length } });
  } catch (error) {
    logger.error('Error fetching team attendance for today', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching team attendance' });
  }
};

export const getPendingAttendance = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    // A manager reviews their team, never their own entries.
    const filter = { approvalStatus: 'pending', ...reviewFilter(await scopeOf(req)) };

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
    const captured = parseCapturedAt(req.body?.capturedAt);
    if (captured.ok === false) {
      return res.status(400).json({ message: captured.message });
    }
    const checkInTime = captured.value ?? new Date();
    const location = parseLocation(req.body?.location, checkInTime);
    if (location.ok === false) {
      return res.status(400).json({ message: location.message });
    }
    const employee = await resolveEmployeeId(req, res);
    if (!employee) return;

    const today = startOfZonedDay(checkInTime);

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
      checkInLocation: location.value,
      capturedOffline: captured.value !== undefined,
      status,
      totalHours: 0,
      breakTime: 0,
      isManualEntry: true,
      approvalStatus: 'pending',
      requestedBy: employee,
      entrySource: 'manual'
    });
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    
    const { io } = await import('../../../server');
    io.emit('attendance:checkin-requested', broadcastPayload(attendance));
    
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
    const captured = parseCapturedAt(req.body?.capturedAt);
    if (captured.ok === false) {
      return res.status(400).json({ message: captured.message });
    }
    const checkOutTime = captured.value ?? new Date();
    const location = parseLocation(req.body?.location, checkOutTime);
    if (location.ok === false) {
      return res.status(400).json({ message: location.message });
    }
    const employee = await resolveEmployeeId(req, res);
    if (!employee) return;

    const today = startOfZonedDay(checkOutTime);

    const attendance = await Attendance.findOne({
      employee,
      date: today
    }).select('+checkInLocation +checkOutLocation');
    
    if (!attendance) {
      return res.status(404).json({ message: 'No check-in record found for today' });
    }
    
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
    attendance.checkOutLocation = location.value;
    if (captured.value) attendance.capturedOffline = true;
    attendance.totalHours = Math.max(0, totalHours - breakTimeHours);
    
    if (isHalfDay(await resolveRulesForEmployee(attendance.employee), attendance.totalHours)) {
      attendance.status = 'half-day';
    } else if (attendance.status !== 'late') {
      attendance.status = 'present';
    }
    
    // If it's a manual entry, it needs approval
    if (attendance.isManualEntry) {
      attendance.approvalStatus = 'pending';
    }
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    
    const { io } = await import('../../../server');
    io.emit('attendance:checkout-requested', broadcastPayload(attendance));
    
    res.json({
      message: attendance.isManualEntry ? 'Check-out request submitted for approval' : 'Checked out successfully',
      attendance
    });
  } catch (error) {
    logger.error('Check-out error', { message: error.message });
    res.status(400).json({ message: 'Error checking out', error: error.message });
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
    const employee = await resolveEmployeeId(req, res);
    if (!employee) return;

    if (project && !mongoose.Types.ObjectId.isValid(project)) {
      return res.status(400).json({ message: 'Invalid project id' });
    }

    const attendanceDate = parseZonedDay(date);
    if (!attendanceDate) {
      return res.status(400).json({ message: 'A valid date is required' });
    }

    // Check if attendance already exists
    const existingAttendance = await Attendance.findOne({
      employee,
      date: attendanceDate
    });
    
    if (existingAttendance) {
      return res.status(400).json({ message: 'Attendance already exists for this date' });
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
    
    const { io } = await import('../../../server');
    io.emit('attendance:requested', attendance);
    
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

    // The approver is always the authenticated caller. Level>=80 users without an Employee record
    // pass requireManagerPermission, so approvedBy stays empty for them rather than blocking approval.
    const approver = await Employee.findOne({ user: req.user._id }).select('_id').lean();

    attendance.approvalStatus = action === 'approve' ? 'approved' : 'rejected';
    attendance.approvedBy = approver?._id;
    attendance.approvedDate = new Date();

    if (action === 'reject') {
      attendance.rejectionReason = typeof rejectionReason === 'string' ? rejectionReason.trim().slice(0, 500) : undefined;
    }
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    await attendance.populate('approvedBy', 'firstName lastName employeeId');
    
    const { io } = await import('../../../server');
    io.emit('attendance:approved', attendance);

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
    
    const { io } = await import('../../../server');
    io.emit('attendance:card-sync', attendance);
    
    res.json(attendance);
  } catch (error) {
    logger.error('Error syncing card data', { message: error.message });
    res.status(400).json({ message: 'Error syncing card data', error: error.message });
  }
};

export const markAttendance = requestAttendance; // Alias for backward compatibility

export const updateAttendance = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { status, checkIn, checkOut, notes, project } = req.body;

    const attendance = OBJECT_ID.test(id) ? await Attendance.findById(id) : null;
    if (!attendance || !inScope(await scopeOf(req), attendance.employee)) {
      return res.status(404).json({ success: false, message: 'Attendance record not found' });
    }

    // Update fields if provided
    if (status) attendance.status = status;
    if (checkIn) attendance.checkIn = new Date(checkIn);
    if (checkOut) attendance.checkOut = new Date(checkOut);
    if (notes !== undefined) attendance.notes = notes;
    if (project !== undefined) {
      if (project && !mongoose.Types.ObjectId.isValid(project)) {
        return res.status(400).json({ success: false, message: 'Invalid project id' });
      }
      attendance.project = project || undefined;
    }
    
    // Recalculate total hours if both times are present
    if (attendance.checkOut && attendance.checkIn) {
      const totalMilliseconds = attendance.checkOut.getTime() - attendance.checkIn.getTime();
      const totalHours = totalMilliseconds / (1000 * 60 * 60);
      const breakTimeHours = attendance.breakTime / 60;
      attendance.totalHours = Math.max(0, totalHours - breakTimeHours);
    }
    
    await attendance.save();
    await attendance.populate('employee', 'firstName lastName employeeId');
    
    const { io } = await import('../../../server');
    io.emit('attendance:updated', attendance);
    res.json({ success: true, data: attendance });
  } catch (error) {
    logger.error('Error updating attendance', { message: error.message });
    res.status(400).json({ success: false, message: 'Error updating attendance' });
  }
};

export const deleteAttendance = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    
    const attendance = OBJECT_ID.test(id) ? await Attendance.findById(id).select('employee') : null;
    if (!attendance || !inScope(await scopeOf(req), attendance.employee)) {
      return res.status(404).json({ message: 'Attendance record not found' });
    }
    await attendance.deleteOne();
    
    const { io } = await import('../../../server');
    io.emit('attendance:deleted', { id });
    io.emit('attendance:updated', { deleted: id });
    res.json({ message: 'Attendance record deleted successfully' });
  } catch (error) {
    logger.error('Error deleting attendance', { message: error.message });
    res.status(400).json({ message: 'Error deleting attendance', error: error.message });
  }
};