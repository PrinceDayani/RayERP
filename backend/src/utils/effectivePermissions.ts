import { Types } from 'mongoose';
import Employee from '../modules/hr/employees/Employee';
import Department from '../modules/hr/departments/Department';

// Role level at or above which a role is treated as an administrator.
export const ADMIN_LEVEL = 80;

const CACHE_KEY = Symbol('effectivePermissions');

// Department grants per user, kept briefly so resolving them on every request stays cheap.
// A department or employee change takes effect within DEPARTMENT_TTL_MS.
const DEPARTMENT_TTL_MS = 60 * 1000;
const departmentGrants = new Map<string, { permissions: string[]; expires: number }>();

const loadDepartmentGrants = async (userId: string): Promise<string[]> => {
  const cached = departmentGrants.get(userId);
  if (cached && cached.expires > Date.now()) return cached.permissions;
  const employee = await Employee.findOne({ user: userId }).select('department departments').lean();
  const names = employee
    ? Array.from(new Set([...(employee.departments || []), ...(employee.department ? [employee.department] : [])]))
    : [];
  const permissions = names.length > 0
    ? (await Department.find({ name: { $in: names }, status: 'active' }).select('permissions').lean())
        .flatMap(dept => dept.permissions || [])
    : [];
  departmentGrants.set(userId, { permissions, expires: Date.now() + DEPARTMENT_TTL_MS });
  return permissions;
};

export const roleName = (user: any): string => {
  const role = user?.role;
  if (role && typeof role === 'object' && typeof role.name === 'string') return role.name;
  return typeof role === 'string' ? role : '';
};

export const roleLevel = (user: any): number => {
  const role = user?.role;
  return role && typeof role === 'object' ? Number(role.level) || 0 : 0;
};

export const isRoot = (user: any): boolean => roleName(user).toLowerCase() === 'root';

/**
 * Every permission the user holds: the role's permissions plus those of each active department
 * the user's Employee record belongs to (found through the Employee.user bridge). Root and
 * wildcard roles resolve to ['*']. The result is memoised on the user object, so repeated checks
 * within one request cost one lookup.
 */
export const getEffectivePermissions = async (user: any): Promise<Set<string>> => {
  if (!user) return new Set();
  if (user[CACHE_KEY]) return user[CACHE_KEY];

  const rolePermissions: string[] = Array.isArray(user.role?.permissions) ? user.role.permissions : [];
  let result: Set<string>;
  if (isRoot(user) || rolePermissions.includes('*')) {
    result = new Set(['*']);
  } else {
    result = new Set(rolePermissions);
    if (user._id && Types.ObjectId.isValid(String(user._id))) {
      (await loadDepartmentGrants(String(user._id))).forEach(perm => result.add(perm));
    }
  }

  Object.defineProperty(user, CACHE_KEY, { value: result, enumerable: false, configurable: true });
  return result;
};

/** The permissions already resolved for this user object (see protect), or undefined. */
export const peekEffectivePermissions = (user: any): Set<string> | undefined => user?.[CACHE_KEY];

export const hasPermission = async (user: any, permission: string): Promise<boolean> => {
  const permissions = await getEffectivePermissions(user);
  return permissions.has('*') || permissions.has(permission);
};

export const hasAnyPermission = async (user: any, wanted: string[]): Promise<boolean> => {
  const permissions = await getEffectivePermissions(user);
  return permissions.has('*') || wanted.some(perm => permissions.has(perm));
};

/** Root, a wildcard role, or a role at administrator level. */
export const isAdmin = async (user: any): Promise<boolean> =>
  isRoot(user) || roleLevel(user) >= ADMIN_LEVEL || (await getEffectivePermissions(user)).has('*');
