import { Role } from '../../../models/Role';
import User from '../../../models/User';
import Employee from '../../hr/employees/Employee';
import Department from '../../hr/departments/Department';
import { notifyUsers } from '../../../services/hierarchyService';
import { NotificationData } from '../../../utils/notificationEmitter';
import { projectScope, ProjectScope } from './access';

/**
 * Active users granted any of [permissions] by name, through their role or an active department.
 * Wildcard roles (Root) are left out so they are not sent every reminder.
 */
export const userIdsWithPermission = async (permissions: string[]): Promise<string[]> => {
  const [roles, departments] = await Promise.all([
    Role.find({ permissions: { $in: permissions }, isActive: true }).select('_id').lean(),
    Department.find({ permissions: { $in: permissions }, status: 'active' }).select('name').lean()
  ]);
  const names = departments.map(d => d.name);
  const [roleUsers, employees] = await Promise.all([
    roles.length ? User.find({ role: { $in: roles.map(r => r._id) }, status: 'active' }).select('_id').lean() : [],
    names.length
      ? Employee.find({ status: 'active', $or: [{ department: { $in: names } }, { departments: { $in: names } }] })
          .select('user')
          .lean()
      : []
  ]);
  const departmentUserIds = employees.map(e => e.user).filter(Boolean);
  const activeDepartmentUsers = departmentUserIds.length
    ? await User.find({ _id: { $in: departmentUserIds }, status: 'active' }).select('_id').lean()
    : [];
  return [...new Set([...roleUsers, ...activeDepartmentUsers].map(u => String(u._id)))];
};

/**
 * Holders of [permissions] grouped for per-project reminders: returns a function giving the
 * holders who can see a given project (all projects for holders of [managePermission]).
 */
export const projectRecipients = async (permissions: string[], managePermission: string) => {
  const ids = await userIdsWithPermission(permissions);
  const users = ids.length ? await User.find({ _id: { $in: ids } }).populate('role') : [];
  const scopes = new Map<string, ProjectScope>();
  for (const user of users) scopes.set(String(user._id), await projectScope(user, managePermission));
  return (projectId: unknown): string[] =>
    [...scopes]
      .filter(([, scope]) => scope === 'all' || (!!projectId && scope.some(id => String(id) === String(projectId))))
      .map(([id]) => id);
};

/** Sends one notification per user; ids may repeat. Failures are logged by the emitter. */
export const notify = (userIds: Iterable<unknown>, notification: NotificationData) =>
  notifyUsers([...userIds].filter(Boolean).map(String), notification);
