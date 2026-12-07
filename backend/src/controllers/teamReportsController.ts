import { Request, Response } from 'express';
import Attendance from '../modules/hr/attendance/Attendance';
import DailyReport from '../models/DailyReport';
import Employee from '../modules/hr/employees/Employee';
import Leave from '../modules/hr/leave/Leave';
import MaterialRequest from '../models/MaterialRequest';
import SafetyIncident from '../models/SafetyIncident';
import {
  isApprover,
  isManagement,
  loadViewer,
  reviewFilter,
  scopeFilter,
  scopeFor,
  scopeUserIds
} from '../services/hierarchyService';
import { addZonedDays, startOfZonedDay, zonedTimeToUtc } from '../utils/timezoneHelper';
import { dayKey } from '../modules/organization/workSchedule/scheduleService';
import { awayOn } from '../modules/hr/leave/availability';
import { logger } from '../utils/logger';

// Team leaders and management: timesheet and site reports for their scope.
// Management only: the dashboard.

const TEAM_CAP = 500;
const FEED_PAGE_SIZE = 30;
const OVERTIME_AFTER_HOURS = 9;
const OBJECT_ID = /^[a-f\d]{24}$/i;

const monthRange = (month: unknown, year: unknown): { start: Date; end: Date } | null => {
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(y) || y < 2000 || y > 2100) return null;
  return { start: zonedTimeToUtc(y, m, 1), end: zonedTimeToUtc(y, m + 1, 1) };
};

// The caller's place in the hierarchy, so the app shows the right tabs and actions.
export const getMyRole = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    const manager = viewer.employee?.manager
      ? await Employee.findById(viewer.employee.manager).select('firstName lastName').lean()
      : null;
    res.json({
      success: true,
      data: {
        tier: viewer.employee?.tier ?? null,
        hasEmployee: Boolean(viewer.employee),
        isManagement: isManagement(viewer),
        isApprover: await isApprover(viewer),
        reportsTo: manager ? `${manager.firstName} ${manager.lastName}`.trim() : null
      }
    });
  } catch (error) {
    logger.error('Error resolving role', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error resolving role' });
  }
};

// People x days for a month: who is in scope and each attendance record (no locations).
export const getTeamTimesheet = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    if (!(await isApprover(viewer))) {
      return res.status(403).json({ success: false, message: 'Team leader or management access required' });
    }
    const range = monthRange(req.query.month, req.query.year);
    if (!range) {
      return res.status(400).json({ success: false, message: 'month (1-12) and year are required' });
    }
    const scope = await scopeFor(viewer);
    const employees = await Employee.find({
      status: 'active',
      ...(scope.all ? {} : { _id: { $in: scope.employeeIds } })
    })
      .select('firstName lastName employeeId position tier manager')
      .sort({ firstName: 1, lastName: 1 })
      .limit(TEAM_CAP)
      .lean();
    const records = await Attendance.find({
      date: { $gte: range.start, $lt: range.end },
      employee: { $in: employees.map(e => e._id) }
    })
      .select('employee date status approvalStatus totalHours checkIn checkOut capturedOffline')
      .lean();

    res.json({ success: true, data: { month: range.start, employees, records } });
  } catch (error) {
    logger.error('Error building team timesheet', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error building timesheet' });
  }
};

export const getManagementDashboard = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    if (!isManagement(viewer)) {
      return res.status(403).json({ success: false, message: 'Management access required' });
    }
    const scope = await scopeFor(viewer);
    const today = startOfZonedDay();
    const [thisYear, thisMonth] = dayKey(today).split('-').map(Number);
    const monthStart = zonedTimeToUtc(thisYear, thisMonth, 1);
    const users = await scopeUserIds(scope);
    const usersFilter = users === 'all' ? {} : { $in: users };

    const [active, todayRecords, monthRecords, pendingAttendance, pendingLeave, pendingMaterials, activeIncidents] =
      await Promise.all([
        Employee.find({ status: 'active', ...(scope.all ? {} : { _id: { $in: scope.employeeIds } }) })
          .select('_id workSchedule department departments')
          .lean(),
        Attendance.find({ date: { $gte: today, $lt: addZonedDays(today, 1) }, ...scopeFilter(scope) })
          .select('employee status approvalStatus')
          .lean(),
        Attendance.find({ date: { $gte: monthStart, $lt: addZonedDays(today, 1) }, ...scopeFilter(scope) })
          .select('date status approvalStatus totalHours')
          .lean(),
        Attendance.countDocuments({ approvalStatus: 'pending', ...reviewFilter(scope) }),
        Leave.countDocuments({ status: 'pending', ...reviewFilter(scope) }),
        MaterialRequest.countDocuments({ status: 'pending', requestedBy: users === 'all' ? { $ne: viewer.userId } : usersFilter }),
        // Full scope (Root, management) has no reporter filter: `reportedBy: {}` would fail the ObjectId cast.
        SafetyIncident.countDocuments({ status: { $in: ['open', 'acknowledged'] }, ...(users === 'all' ? {} : { reportedBy: usersFilter }) })
      ]);

    const counted = (r: { approvalStatus?: string }) => r.approvalStatus !== 'rejected';
    const presentToday = todayRecords.filter(counted);
    // People on approved leave, a public holiday or their weekly off are away, not missing.
    const presentIds = new Set(presentToday.map(r => String(r.employee)));
    const notPresent = active.filter(e => !presentIds.has(String(e._id)));
    const away = [...(await awayOn(notPresent, dayKey(today))).values()];
    const onLeave = away.filter(a => a.kind === 'leave').length;
    const off = away.length - onLeave;
    const activeEmployees = active.length;
    const monthCounted = monthRecords.filter(counted);
    const byDay = new Map<string, number>();
    for (let d = new Date(monthStart); d <= today; d = addZonedDays(d, 1)) byDay.set(dayKey(d), 0);
    monthCounted.forEach(r => {
      const key = dayKey(new Date(r.date));
      byDay.set(key, (byDay.get(key) ?? 0) + 1);
    });

    res.json({
      success: true,
      data: {
        today: {
          day: today,
          activeEmployees,
          present: presentToday.length,
          late: presentToday.filter(r => r.status === 'late').length,
          notIn: notPresent.length - away.length,
          onLeave,
          off
        },
        month: {
          start: monthStart,
          totalHours: monthCounted.reduce((sum, r) => sum + (r.totalHours || 0), 0),
          overtimeHours: monthCounted.reduce((sum, r) => sum + Math.max(0, (r.totalHours || 0) - OVERTIME_AFTER_HOURS), 0),
          lateDays: monthCounted.filter(r => r.status === 'late').length,
          presentByDay: [...byDay.entries()].map(([day, present]) => ({ day, present }))
        },
        pending: {
          attendance: pendingAttendance,
          leave: pendingLeave,
          materials: pendingMaterials,
          incidents: activeIncidents
        }
      }
    });
  } catch (error) {
    logger.error('Error building management dashboard', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error building dashboard' });
  }
};

// Daily site reports submitted by the viewer's team, newest first; optional ?project=<id>.
export const getTeamSiteReports = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    if (!(await isApprover(viewer))) {
      return res.status(403).json({ success: false, message: 'Team leader or management access required' });
    }
    const users = await scopeUserIds(await scopeFor(viewer));
    const filter: Record<string, unknown> = users === 'all' ? {} : { reportedBy: { $in: users } };
    if (req.query.project !== undefined) {
      if (typeof req.query.project !== 'string' || !OBJECT_ID.test(req.query.project)) {
        return res.status(400).json({ success: false, message: 'Invalid project id' });
      }
      filter.project = req.query.project;
    }
    const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
    const [reports, total] = await Promise.all([
      DailyReport.find(filter)
        .select('project reportedBy reportDate activities blockers nextSteps notes status createdAt')
        .populate('project', 'name')
        .populate('reportedBy', 'name')
        .sort({ reportDate: -1, createdAt: -1 })
        .skip((page - 1) * FEED_PAGE_SIZE)
        .limit(FEED_PAGE_SIZE)
        .lean(),
      DailyReport.countDocuments(filter)
    ]);
    res.json({ success: true, data: reports, pagination: { page, limit: FEED_PAGE_SIZE, total } });
  } catch (error) {
    logger.error('Error fetching team site reports', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching site reports' });
  }
};
