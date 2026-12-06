import express from 'express';
import { protect } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import Employee from '../modules/hr/employees/Employee';
import Project from '../models/Project';
import Task from '../models/Task';
import { Invoice } from '../models/Finance';
import Budget from '../models/Budget';
import Notification from '../models/Notification';
import ActivityLog from '../models/ActivityLog';
import User from '../models/User';
import { Role } from '../models/Role';
import { io } from '../server';
import { logger } from '../utils/logger';
import FinancialEntry from '../models/FinancialEntry';
import Leave from '../modules/hr/leave/Leave';
import Attendance from '../modules/hr/attendance/Attendance';
import { addZonedDays, appTimezone, startOfZonedDay, zonedTimeToUtc } from '../utils/timezoneHelper';
import { dayKey } from '../modules/organization/workSchedule/scheduleService';
// Cache invalidation will be handled by model hooks if needed

const router = express.Router();

// In-memory cache with 5min TTL
let statsCache: { data: any; timestamp: number } | null = null;
let analyticsCache: { data: any; timestamp: number } | null = null;
const CACHE_TTL = 300000; // 5 minutes

// Cache invalidation helper
const invalidateCache = () => {
  statsCache = null;
  analyticsCache = null;
};

// Get real-time dashboard stats - OPTIMIZED
router.get('/stats', protect, requirePermission('dashboard.view'), async (req, res) => {
  try {
    // Return cached data if fresh
    if (statsCache && Date.now() - statsCache.timestamp < CACHE_TTL) {
      return res.json({ success: true, data: statsCache.data, cached: true });
    }

    // Use aggregation for ultra-fast counting
    const [employeeStats, projectStats, taskStats, salesStats] = await Promise.all([
      Employee.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            active: [{ $match: { status: 'active' } }, { $count: 'count' }]
          }
        }
      ]),
      Project.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            active: [{ $match: { status: 'active' } }, { $count: 'count' }],
            completed: [{ $match: { status: 'completed' } }, { $count: 'count' }],
            financials: [{ $group: { _id: null, revenue: { $sum: '$budget' }, expenses: { $sum: '$spentBudget' } } }]
          }
        }
      ]),
      Task.aggregate([
        {
          $facet: {
            total: [{ $count: 'count' }],
            completed: [{ $match: { status: 'completed' } }, { $count: 'count' }],
            inProgress: [{ $match: { status: 'in-progress' } }, { $count: 'count' }],
            pending: [{ $match: { status: 'todo' } }, { $count: 'count' }]
          }
        }
      ]),
      Invoice.aggregate([
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$totalAmount' },
            totalPaid: { $sum: '$paidAmount' },
            count: { $sum: 1 },
            overdueCount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $lt: ['$dueDate', new Date()] },
                      { $gt: ['$balanceAmount', 0] }
                    ]
                  },
                  1,
                  0
                ]
              }
            },
            overdueAmount: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $lt: ['$dueDate', new Date()] },
                      { $gt: ['$balanceAmount', 0] }
                    ]
                  },
                  '$balanceAmount',
                  0
                ]
              }
            }
          }
        }
      ])
    ]);

    // Separate sales and project data for executive view
    const salesRevenue = salesStats[0]?.totalRevenue || 0;
    const salesPaid = salesStats[0]?.totalPaid || 0;
    const salesCount = salesStats[0]?.count || 0;
    const projectRevenue = projectStats[0].financials[0]?.revenue || 0;
    const projectExpenses = projectStats[0].financials[0]?.expenses || 0;

    const stats = {
      totalEmployees: employeeStats[0].total[0]?.count || 0,
      activeEmployees: employeeStats[0].active[0]?.count || 0,
      totalProjects: projectStats[0].total[0]?.count || 0,
      activeProjects: projectStats[0].active[0]?.count || 0,
      completedProjects: projectStats[0].completed[0]?.count || 0,
      totalTasks: taskStats[0].total[0]?.count || 0,
      completedTasks: taskStats[0].completed[0]?.count || 0,
      inProgressTasks: taskStats[0].inProgress[0]?.count || 0,
      pendingTasks: taskStats[0].pending[0]?.count || 0,

      // Combined revenue (for backward compatibility)
      revenue: salesRevenue > 0 ? salesRevenue : projectRevenue,
      expenses: projectExpenses,
      profit: (salesRevenue > 0 ? salesRevenue : projectRevenue) - projectExpenses,

      // Separated data for executive view
      salesRevenue: salesRevenue,
      salesPaid: salesPaid,
      salesPending: salesRevenue - salesPaid,
      salesCount: salesCount,

      projectRevenue: projectRevenue,
      projectExpenses: projectExpenses,
      projectProfit: projectRevenue - projectExpenses,

      // Invoice specific metrics
      overdueInvoices: salesStats[0]?.overdueCount || 0,
      overdueAmount: salesStats[0]?.overdueAmount || 0,

      // Currency information
      currency: 'INR',
      currencySymbol: '₹',

      timestamp: new Date().toISOString()
    };

    // Cache the result
    statsCache = { data: stats, timestamp: Date.now() };

    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch dashboard stats' });
  }
});

// Get real-time analytics - OPTIMIZED
router.get('/analytics', protect, requirePermission('analytics.view'), async (req, res) => {
  try {
    // Return cached data if fresh
    if (analyticsCache && Date.now() - analyticsCache.timestamp < CACHE_TTL) {
      return res.json({ success: true, data: analyticsCache.data, cached: true });
    }

    const currentYear = new Date().getFullYear();
    const [projects, taskDistribution, employees, recentActivityLogs] = await Promise.all([
      Project.find().select('name progress status').lean().limit(5).sort({ updatedAt: -1 }),
      Task.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Employee.aggregate([
        { $group: { _id: '$department', count: { $sum: 1 } } }
      ]),
      ActivityLog.find()
        .sort({ timestamp: -1 })
        .limit(20)
        .populate('user', 'name')
        .populate('projectId', 'name')
        .lean()
    ]);

    const projectProgress = projects.map(p => ({
      name: p.name,
      progress: p.progress || 0,
      status: p.status
    }));

    const taskMap = taskDistribution.reduce((acc, t) => ({ ...acc, [t._id]: t.count }), {} as any);
    const taskDist = [
      { name: 'Completed', value: taskMap['completed'] || 0 },
      { name: 'In Progress', value: taskMap['in-progress'] || 0 },
      { name: 'Pending', value: taskMap['todo'] || 0 }
    ];

    // Generate monthly revenue data for all 12 months
    const monthlyRevenue = await Project.aggregate([
      {
        $match: {
          createdAt: { $gte: new Date(currentYear, 0, 1) }
        }
      },
      {
        $group: {
          _id: { $month: '$createdAt' },
          revenue: { $sum: '$budget' },
          expenses: { $sum: '$spentBudget' }
        }
      }
    ]);

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const revenueMap = monthlyRevenue.reduce((acc, m) => ({ ...acc, [m._id]: m }), {} as any);
    const monthlyRevenueData = monthNames.map((month, idx) => ({
      month,
      revenue: revenueMap[idx + 1]?.revenue || 0,
      expenses: revenueMap[idx + 1]?.expenses || 0
    }));

    // Generate team productivity data
    const teamProductivity = await Task.aggregate([
      {
        $lookup: {
          from: 'employees',
          localField: 'assignedTo',
          foreignField: '_id',
          as: 'employee'
        }
      },
      { $unwind: { path: '$employee', preserveNullAndEmptyArrays: true } },
      {
        $group: {
          _id: '$employee.department',
          completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $ne: ['$status', 'completed'] }, 1, 0] } }
        }
      },
      { $match: { _id: { $ne: null } } }
    ]);

    const teamProductivityData = teamProductivity.map(t => ({
      name: t._id || 'Unassigned',
      completed: t.completed,
      pending: t.pending
    }));

    // Format recent activity
    const recentActivity = recentActivityLogs.map(log => ({
      id: log._id.toString(),
      type: log.resourceType || 'system',
      description: log.action || log.details || 'Activity',
      time: new Date(log.timestamp).toLocaleString()
    }));

    const analyticsData = {
      projectProgress,
      taskDistribution: taskDist,
      monthlyRevenue: monthlyRevenueData,
      teamProductivity: teamProductivityData,
      recentActivity,
      timestamp: new Date().toISOString()
    };

    // Cache the result
    analyticsCache = { data: analyticsData, timestamp: Date.now() };

    res.json({ success: true, data: analyticsData });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch analytics' });
  }
});

// Get trends data (percentage changes from last period)
router.get('/trends', protect, requirePermission('dashboard.view'), async (req, res) => {
  try {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const [currentPeriod, previousPeriod] = await Promise.all([
      Promise.all([
        Employee.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
        Project.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
        Task.countDocuments({ createdAt: { $gte: thirtyDaysAgo } }),
        Invoice.aggregate([{
          $match: { createdAt: { $gte: thirtyDaysAgo } }
        }, {
          $group: {
            _id: null,
            revenue: { $sum: '$totalAmount' },
            expenses: { $sum: '$paidAmount' }
          }
        }])
      ]),
      Promise.all([
        Employee.countDocuments({ createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } }),
        Project.countDocuments({ createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } }),
        Task.countDocuments({ createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } }),
        Invoice.aggregate([{
          $match: { createdAt: { $gte: sixtyDaysAgo, $lt: thirtyDaysAgo } }
        }, {
          $group: {
            _id: null,
            revenue: { $sum: '$totalAmount' },
            expenses: { $sum: '$paidAmount' }
          }
        }])
      ])
    ]);

    const calculateTrend = (current: number, previous: number) => {
      if (previous === 0) return { value: current > 0 ? 100 : 0, direction: 'up' as const };
      const change = ((current - previous) / previous) * 100;
      return {
        value: Math.abs(Math.round(change)),
        direction: change >= 0 ? 'up' as const : 'down' as const
      };
    };

    const currentRevenue = currentPeriod[3][0]?.revenue || 0;
    const currentExpenses = currentPeriod[3][0]?.expenses || 0;
    const previousRevenue = previousPeriod[3][0]?.revenue || 0;
    const previousExpenses = previousPeriod[3][0]?.expenses || 0;

    const trends = {
      employees: calculateTrend(currentPeriod[0], previousPeriod[0]),
      projects: calculateTrend(currentPeriod[1], previousPeriod[1]),
      tasks: calculateTrend(currentPeriod[2], previousPeriod[2]),
      revenue: calculateTrend(currentRevenue, previousRevenue),
      expenses: calculateTrend(currentExpenses, previousExpenses),
      profit: calculateTrend(currentRevenue - currentExpenses, previousRevenue - previousExpenses)
    };

    res.json({ success: true, data: trends });
  } catch (error: any) {
    logger.error('Trends error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Failed to fetch trends' });
  }
});

// Clear cache endpoint (for admin)
router.post('/clear-cache', protect, requirePermission('system.manage'), (req, res) => {
  invalidateCache();
  res.json({ success: true, message: 'Dashboard cache cleared' });
});

// Get personalized user dashboard data
router.get('/user-dashboard', protect, requirePermission('dashboard.view'), async (req, res) => {
  try {
    const userId = (req.user as any)?._id || (req.user as any)?.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'User not authenticated' });
    }

    const user = await User.findById(userId).populate('role');
    if (!user) return res.status(404).json({ success: false, message: 'User not found' });

    const employee = await Employee.findOne({ user: userId });

    const userRole = user.role as any;
    const permissions = new Set<string>(userRole?.permissions || []);

    // Build project query — always include owner (userId), optionally employee-based fields
    const projectOrConditions: any[] = [{ owner: userId }];
    if (employee && employee._id) {
      projectOrConditions.push({ managers: employee._id }, { team: employee._id });
    }

    const userProjects = await Project.find({
      $or: projectOrConditions,
      status: { $in: ['planning', 'active', 'on-hold'] }
    }).select('name status progress budget spentBudget currency startDate endDate').lean().limit(10);

    const projectIds = userProjects.map(p => p._id);

    // Tasks require an employee record since assignedTo refs Employee
    const userTasks = employee?._id ? await Task.find({
      assignedTo: employee._id,
      status: { $ne: 'completed' }
    }).populate('project', 'name').sort({ dueDate: 1 }).limit(20).lean() : [];

    // Get personalized notifications
    const notifications = await Notification.find({
      userId: userId,
      read: false
    }).sort({ createdAt: -1 }).limit(10).lean();

    // Get project activity for user's projects
    const projectActivity = await ActivityLog.find({
      projectId: { $in: projectIds },
      resourceType: { $in: ['project', 'task', 'file', 'comment', 'budget'] }
    }).sort({ timestamp: -1 }).limit(20).lean();

    // Get user's own activity
    const userActivity = await ActivityLog.find({
      user: userId
    }).sort({ timestamp: -1 }).limit(10).lean();

    // Task statistics
    const taskStats = {
      total: userTasks.length,
      todo: userTasks.filter(t => t.status === 'todo').length,
      inProgress: userTasks.filter(t => t.status === 'in-progress').length,
      review: userTasks.filter(t => t.status === 'review').length,
      blocked: userTasks.filter(t => t.status === 'blocked').length,
      overdue: userTasks.filter(t => t.dueDate && new Date(t.dueDate) < new Date() && t.status !== 'completed').length
    };

    const responseData: any = {
      projects: userProjects,
      tasks: userTasks,
      taskStats,
      notifications,
      projectActivity,
      userActivity,
      permissions: {
        finance: permissions.has('finance.view') || permissions.has('*'),
        budget: permissions.has('budget.view') || permissions.has('*'),
        projects: permissions.has('projects.view') || permissions.has('*'),
        tasks: permissions.has('tasks.view') || permissions.has('*')
      }
    };

    // Add budget data if user has budget permission
    if (permissions.has('budget.view') || permissions.has('*')) {
      const userBudgets = await Budget.find({
        $or: [
          { createdBy: userId },
          { projectId: { $in: projectIds } },
          { 'approvals.userId': userId }
        ],
        status: { $in: ['draft', 'pending', 'approved', 'active'] }
      }).select('budgetName projectName departmentName status totalBudget actualSpent utilizationPercentage approvals').lean().limit(10);

      responseData.budgets = userBudgets.map(b => ({
        ...b,
        userApprovalStatus: Array.isArray(b.approvals) 
          ? b.approvals.find((a: any) => a.userId?.toString() === userId.toString())?.status || 'not-required'
          : 'not-required'
      }));
    }

    // Add financial data if user has finance permission
    if (permissions.has('finance.view') || permissions.has('*')) {
      const [salesStats, projectFinancials] = await Promise.all([
        Invoice.aggregate([
          {
            $group: {
              _id: null,
              totalRevenue: { $sum: '$totalAmount' },
              totalPaid: { $sum: '$paidAmount' },
              count: { $sum: 1 }
            }
          }
        ]),
        Project.aggregate([
          { $match: { _id: { $in: projectIds } } },
          {
            $group: {
              _id: null,
              totalBudget: { $sum: '$budget' },
              totalSpent: { $sum: '$spentBudget' }
            }
          }
        ])
      ]);

      responseData.financials = {
        salesRevenue: salesStats[0]?.totalRevenue || 0,
        salesPaid: salesStats[0]?.totalPaid || 0,
        salesPending: (salesStats[0]?.totalRevenue || 0) - (salesStats[0]?.totalPaid || 0),
        salesCount: salesStats[0]?.count || 0,
        projectBudget: projectFinancials[0]?.totalBudget || 0,
        projectSpent: projectFinancials[0]?.totalSpent || 0
      };
    }

    res.json({ success: true, data: responseData });
  } catch (error: any) {
    logger.error('User dashboard error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Failed to fetch user dashboard data', error: error.message });
  }
});

const OVERVIEW_RANGE_DAYS = { '7d': 7, '30d': 30, '90d': 90, '1y': 365 } as const;
type OverviewRange = keyof typeof OVERVIEW_RANGE_DAYS;
const OVERVIEW_TTL = 60 * 1000;
const overviewCache = new Map<OverviewRange, { data: unknown; timestamp: number }>();
const DAY_MS = 24 * 60 * 60 * 1000;
// An active project this many progress points behind its elapsed schedule is "at risk".
const AT_RISK_GAP = 20;

type ProjectHealth = 'on-track' | 'at-risk' | 'delayed' | 'completed';

const projectHealth = (p: { status: string; progress?: number; startDate?: Date; endDate?: Date }, now: Date): ProjectHealth => {
  if (p.status === 'completed') return 'completed';
  if (p.endDate && p.endDate < now) return 'delayed';
  if (p.startDate && p.endDate && p.endDate > p.startDate) {
    const elapsed = (now.getTime() - p.startDate.getTime()) / (p.endDate.getTime() - p.startDate.getTime());
    if ((p.progress || 0) < Math.min(1, Math.max(0, elapsed)) * 100 - AT_RISK_GAP) return 'at-risk';
  }
  return 'on-track';
};

const percentChange = (now: number, before: number): number | null =>
  before > 0 ? Math.round(((now - before) / before) * 1000) / 10 : null;

// Company overview for the admin dashboard: KPIs with a 6-month trend, invoiced vs expenses,
// task mix, department productivity, active projects with health, recent activity and alerts.
router.get('/overview', protect, requirePermission('dashboard.view'), async (req, res) => {
  try {
    const range: OverviewRange = (req.query.range as string) in OVERVIEW_RANGE_DAYS ? (req.query.range as OverviewRange) : '30d';
    const hit = overviewCache.get(range);
    if (hit && Date.now() - hit.timestamp < OVERVIEW_TTL) {
      return res.json({ success: true, data: hit.data, cached: true });
    }

    const now = new Date();
    const tz = appTimezone();
    const monthAgo = new Date(now.getTime() - 30 * DAY_MS);
    const [year, month] = dayKey(now).split('-').map(Number);
    // Ends of the last six calendar months in the business timezone; the last point is "now".
    const monthEnds = Array.from({ length: 6 }, (_, i) => (i === 5 ? now : zonedTimeToUtc(year, month - 4 + i, 1)));
    const liveProjects = { deletedAt: null };

    const cumulative = (model: any, filter: Record<string, unknown> = {}) =>
      Promise.all(monthEnds.map(end => model.countDocuments({ ...filter, createdAt: { $lte: end } })));

    const overdue = { $and: [{ $ne: ['$status', 'completed'] }, { $eq: [{ $type: '$dueDate' }, 'date'] }, { $lt: ['$dueDate', now] }] };

    // Finance buckets: days for 7/30/90 days, months for a year
    const days = OVERVIEW_RANGE_DAYS[range];
    const unit = range === '1y' ? 'month' : 'day';
    const buckets = range === '1y'
      ? Array.from({ length: 12 }, (_, i) => zonedTimeToUtc(year, month - 11 + i, 1))
      : Array.from({ length: days }, (_, i) => addZonedDays(startOfZonedDay(now), i - (days - 1)));

    const [
      employeeSeries, projectSeries, taskSeries,
      employeeTotal, projectTotal, taskTotal,
      employeesMonthAgo, projectsMonthAgo, tasksMonthAgo,
      progressAgg, financeAgg, taskMixAgg, productivityAgg,
      activeProjects, activeProjectCount, recentActivity,
      delayedProjects, delayedCount, pendingLeaves, pendingAttendance
    ] = await Promise.all([
      cumulative(Employee), cumulative(Project, liveProjects), cumulative(Task),
      Employee.countDocuments({}), Project.countDocuments(liveProjects), Task.countDocuments({}),
      Employee.countDocuments({ createdAt: { $lte: monthAgo } }),
      Project.countDocuments({ ...liveProjects, createdAt: { $lte: monthAgo } }),
      Task.countDocuments({ createdAt: { $lte: monthAgo } }),
      Project.aggregate([
        { $match: { ...liveProjects, status: 'active' } },
        { $group: { _id: null, average: { $avg: '$progress' }, count: { $sum: 1 } } }
      ]),
      FinancialEntry.aggregate([
        { $match: { status: { $ne: 'rejected' }, date: { $gte: buckets[0], $lte: now } } },
        {
          $group: {
            _id: { $dateTrunc: { date: '$date', unit, timezone: tz } },
            revenue: { $sum: { $cond: [{ $eq: ['$entryType', 'invoice-raised'] }, '$amount', 0] } },
            expenses: { $sum: { $cond: [{ $in: ['$entryType', ['expense', 'payment-made']] }, '$amount', 0] } }
          }
        }
      ]),
      Task.aggregate([
        {
          $group: {
            _id: null,
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
            overdue: { $sum: { $cond: [overdue, 1, 0] } },
            inProgress: { $sum: { $cond: [{ $and: [{ $in: ['$status', ['in-progress', 'review']] }, { $not: [overdue] }] }, 1, 0] } },
            pending: { $sum: { $cond: [{ $and: [{ $in: ['$status', ['todo', 'blocked']] }, { $not: [overdue] }] }, 1, 0] } }
          }
        }
      ]),
      // Tasks are assigned to Users; the department comes from the linked Employee record.
      Task.aggregate([
        { $lookup: { from: 'employees', localField: 'assignedTo', foreignField: 'user', as: 'employee' } },
        { $project: { status: 1, department: { $ifNull: [{ $first: '$employee.department' }, ''] } } },
        {
          $group: {
            _id: '$department',
            total: { $sum: 1 },
            completed: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } }
          }
        },
        { $sort: { total: -1 } },
        { $limit: 8 }
      ]),
      Project.find({ ...liveProjects, status: 'active' })
        .sort({ endDate: 1 })
        .limit(5)
        .select('name progress status startDate endDate budget spentBudget managers')
        .populate('managers', 'name')
        .lean(),
      Project.countDocuments({ ...liveProjects, status: 'active' }),
      ActivityLog.find()
        .sort({ timestamp: -1 })
        .limit(6)
        .select('action resource resourceType details description userName timestamp')
        .lean(),
      Project.find({ ...liveProjects, status: 'active', endDate: { $lt: now } })
        .sort({ endDate: 1 })
        .limit(2)
        .select('name endDate')
        .lean(),
      Project.countDocuments({ ...liveProjects, status: 'active', endDate: { $lt: now } }),
      Leave.countDocuments({ status: 'pending' }),
      Attendance.countDocuments({ approvalStatus: 'pending' })
    ]);

    const kpi = (series: number[], total: number, monthAgoTotal: number) => ({
      total,
      changePct: percentChange(total, monthAgoTotal),
      series: [...series.slice(0, 5), total]
    });

    const byBucket = new Map<number, { revenue: number; expenses: number }>(
      financeAgg.map((b: any) => [new Date(b._id).getTime(), { revenue: b.revenue, expenses: b.expenses }])
    );
    const financePoints = buckets.map(start => ({
      date: start.toISOString(),
      revenue: byBucket.get(start.getTime())?.revenue || 0,
      expenses: byBucket.get(start.getTime())?.expenses || 0
    }));

    const taskMix = taskMixAgg[0] || { total: 0, completed: 0, overdue: 0, inProgress: 0, pending: 0 };
    const activeProgress = progressAgg[0];

    const alerts = [
      ...delayedProjects.map((p: any) => ({
        kind: 'project-delayed',
        title: `${p.name} is past its deadline`,
        detail: `Deadline was ${Math.max(1, Math.round((now.getTime() - new Date(p.endDate).getTime()) / DAY_MS))} day(s) ago`,
        href: `/dashboard/projects/${p._id}`
      })),
      ...(delayedCount > delayedProjects.length
        ? [{ kind: 'project-delayed', title: `${delayedCount - delayedProjects.length} more active project(s) past deadline`, detail: 'Review project deadlines', href: '/dashboard/projects' }]
        : []),
      ...(pendingLeaves ? [{ kind: 'leave', title: `${pendingLeaves} leave request(s) waiting`, detail: 'Pending approval' }] : []),
      ...(pendingAttendance
        ? [{ kind: 'attendance', title: `${pendingAttendance} attendance entr${pendingAttendance === 1 ? 'y' : 'ies'} to approve`, detail: 'Check-ins and requests', href: '/dashboard/hr/employees/attendance' }]
        : []),
      ...(taskMix.overdue ? [{ kind: 'tasks-overdue', title: `${taskMix.overdue} overdue task(s)`, detail: 'Past their due date', href: '/dashboard/tasks' }] : [])
    ];

    const data = {
      range,
      generatedAt: now.toISOString(),
      kpis: {
        employees: kpi(employeeSeries, employeeTotal, employeesMonthAgo),
        projects: kpi(projectSeries, projectTotal, projectsMonthAgo),
        tasks: kpi(taskSeries, taskTotal, tasksMonthAgo),
        progress: { average: Math.round(activeProgress?.average || 0), activeProjects: activeProgress?.count || 0 }
      },
      finance: {
        unit,
        points: financePoints,
        totals: financePoints.reduce((t, p) => ({ revenue: t.revenue + p.revenue, expenses: t.expenses + p.expenses }), { revenue: 0, expenses: 0 })
      },
      tasks: {
        total: taskMix.total,
        completed: taskMix.completed,
        inProgress: taskMix.inProgress,
        pending: taskMix.pending,
        overdue: taskMix.overdue
      },
      productivity: productivityAgg.map((d: any) => ({
        department: d._id || 'Unassigned',
        total: d.total,
        completed: d.completed,
        rate: d.total ? Math.round((d.completed / d.total) * 100) : 0
      })),
      activeProjects: {
        total: activeProjectCount,
        items: activeProjects.map((p: any) => ({
          id: String(p._id),
          name: p.name,
          manager: p.managers?.[0]?.name || null,
          progress: Math.round(p.progress || 0),
          health: projectHealth(p, now),
          deadline: p.endDate || null,
          budget: p.budget || 0,
          spent: p.spentBudget || 0
        }))
      },
      recentActivity: recentActivity.map((a: any) => ({
        id: String(a._id),
        action: a.action,
        resourceType: a.resourceType || a.resource || 'system',
        title: a.details || a.description || a.action,
        user: a.userName || null,
        at: a.timestamp
      })),
      alerts
    };

    overviewCache.set(range, { data, timestamp: Date.now() });
    res.json({ success: true, data });
  } catch (error: any) {
    logger.error('Dashboard overview error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Failed to build dashboard overview' });
  }
});

export default router;
