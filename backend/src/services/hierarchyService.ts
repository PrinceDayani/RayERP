import Employee from '../modules/hr/employees/Employee';
import User from '../models/User';
import { isManagerEmployee } from '../modules/hr/attendance/attendancePermission.middleware';
import { NotificationData, NotificationEmitter } from '../utils/notificationEmitter';

// Reporting lines (HR rail): team member -> team leader -> management; office -> management.
// Root and other level 80+ roles sit above everyone. Employees not yet given a tier keep the
// earlier rule (manager by job title or department permission) until HR assigns one.

const FULL_ACCESS_LEVEL = 80;
const APPROVER_PERMISSION = 'attendance.edit';

type ViewerEmployee = {
  _id: unknown;
  user: unknown;
  tier?: string;
  manager?: unknown;
  position?: string;
  departments?: string[];
  department?: string;
};

export interface Viewer {
  userId: string;
  fullAccess: boolean;
  employee?: ViewerEmployee;
}

/** Whose records a viewer may see or act on. `all` = everyone (Root / level 80+). */
export interface Scope {
  all: boolean;
  employeeIds: string[];
  selfEmployeeId?: string;
}

export const loadViewer = async (userId: string): Promise<Viewer> => {
  const [user, employee] = await Promise.all([
    User.findById(userId).select('role').populate('role', 'level').lean(),
    Employee.findOne({ user: userId }).select('_id user tier manager position departments department').lean()
  ]);
  return {
    userId: String(userId),
    fullAccess: ((user?.role as any)?.level ?? 0) >= FULL_ACCESS_LEVEL,
    employee: employee ?? undefined
  };
};

/** Root / level 80+ or the management tier. */
export const isManagement = (viewer: Viewer): boolean =>
  viewer.fullAccess || viewer.employee?.tier === 'management';

/** May review other people's submissions: management, team leaders, or untiered legacy managers. */
export const isApprover = async (viewer: Viewer): Promise<boolean> => {
  if (isManagement(viewer)) return true;
  return viewer.employee ? isManagerEmployee(viewer.employee, APPROVER_PERMISSION) : false;
};

export const scopeFor = async (viewer: Viewer): Promise<Scope> => {
  const self = viewer.employee;
  const selfEmployeeId = self ? String(self._id) : undefined;
  if (viewer.fullAccess) return { all: true, employeeIds: [], selfEmployeeId };
  if (!self || !selfEmployeeId) return { all: false, employeeIds: [] };

  let others: { _id: unknown }[] = [];
  if (self.tier === 'management') {
    others = await Employee.find({ tier: { $ne: 'management' } }).select('_id').lean();
  } else if (self.tier === 'team_leader') {
    others = await Employee.find({ manager: self._id }).select('_id').lean();
  } else if (!self.tier && (await isManagerEmployee(self, APPROVER_PERMISSION))) {
    const departmentNames = self.departments || (self.department ? [self.department] : []);
    others = await Employee.find({
      $or: [
        { manager: self._id },
        { supervisor: self._id },
        ...(departmentNames.length > 0
          ? [{ departments: { $in: departmentNames } }, { department: { $in: departmentNames } }]
          : [])
      ]
    }).select('_id').lean();
  }
  return {
    all: false,
    employeeIds: [...new Set([selfEmployeeId, ...others.map(e => String(e._id))])],
    selfEmployeeId
  };
};

export const inScope = (scope: Scope, employee: unknown): boolean =>
  scope.all || scope.employeeIds.includes(String((employee as any)?._id ?? employee));

/** Mongo filter on an `employee` field limited to the scope. */
export const scopeFilter = (scope: Scope) => (scope.all ? {} : { employee: { $in: scope.employeeIds } });

/** Scope minus the viewer: what they review (nobody reviews their own entries). */
export const reviewFilter = (scope: Scope) => {
  if (!scope.selfEmployeeId) return scopeFilter(scope);
  return scope.all
    ? { employee: { $ne: scope.selfEmployeeId } }
    : { employee: { $in: scope.employeeIds.filter(id => id !== scope.selfEmployeeId) } };
};

/** User ids behind the scope, for operational records (reports, requests) that reference Users. */
export const scopeUserIds = async (scope: Scope): Promise<string[] | 'all'> => {
  if (scope.all) return 'all';
  const employees = await Employee.find({ _id: { $in: scope.employeeIds } }).select('user').lean();
  return employees.map(e => String(e.user));
};

/** Office staff keep fixed hours; management and site tiers are never late. Untiered employees use
 *  the department permission `attendance.flexible_hours`. */
export const hasFlexibleHours = async (employeeId: string): Promise<boolean> => {
  const employee = await Employee.findById(employeeId).select('tier departments department').lean();
  if (!employee) return false;
  if (employee.tier) return employee.tier !== 'office';
  const names = employee.departments?.length ? employee.departments : employee.department ? [employee.department] : [];
  if (names.length === 0) return false;
  const Department = (await import('../modules/hr/departments/Department')).default;
  const count = await Department.countDocuments({
    name: { $in: names },
    status: 'active',
    permissions: 'attendance.flexible_hours'
  });
  return count > 0;
};

export const managementUserIds = async (): Promise<string[]> => {
  const management = await Employee.find({ tier: 'management' }).select('user').lean();
  return management.map(m => String(m.user));
};

/** Who reviews an employee's submissions: the person they report to, plus all of management when
 *  they report to management (team leaders, office) or have nobody assigned. */
export const reviewerUserIdsFor = async (employeeId: string): Promise<string[]> => {
  const employee = await Employee.findById(employeeId)
    .select('manager tier')
    .populate('manager', 'user tier')
    .lean();
  const manager = employee?.manager as { user?: unknown; tier?: string } | undefined;
  const ids = new Set<string>();
  if (manager?.user) ids.add(String(manager.user));
  if (!manager || manager.tier === 'management' || employee?.tier === 'team_leader' || employee?.tier === 'office') {
    (await managementUserIds()).forEach(id => ids.add(id));
  }
  return [...ids];
};

export const userIdForEmployee = async (employeeId: unknown): Promise<string | undefined> => {
  const employee = await Employee.findById(employeeId).select('user').lean();
  return employee ? String(employee.user) : undefined;
};

export const employeeIdForUser = async (userId: unknown): Promise<string | undefined> => {
  const employee = await Employee.findOne({ user: userId }).select('_id').lean();
  return employee ? String(employee._id) : undefined;
};

/** In-app notifications (saved and pushed over the socket); failures are logged by the emitter. */
export const notifyUsers = async (userIds: Iterable<string>, notification: NotificationData): Promise<void> => {
  await Promise.all([...new Set(userIds)].map(id => NotificationEmitter.sendToUser(id, notification)));
};
