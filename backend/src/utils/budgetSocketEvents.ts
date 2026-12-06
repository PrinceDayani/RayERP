import { Server } from 'socket.io';
import Budget from '../models/Budget';
import { Role } from '../models/Role';
import User from '../models/User';
import Employee from '../modules/hr/employees/Employee';
import Department from '../modules/hr/departments/Department';
import { ADMIN_ROOM } from '../socket/auth.socket';
import { ADMIN_LEVEL } from './effectivePermissions';
import { logger } from './logger';

let io: Server | null = null;

export const initBudgetSocket = (socketIO: Server) => {
  io = socketIO;
};

// Falls back to the server's instance when initBudgetSocket was not called; loaded lazily to avoid a cycle.
const getIo = (): Server | null => io || require('../server').io || null;

/**
 * Users who hold [permission]: administrators (Root, wildcard or role level >= 80) and holders of the
 * permission through their role or an active department.
 */
export const findUserIdsWithPermission = async (permission: string): Promise<string[]> => {
  const roles = await Role.find({
    $or: [{ name: /^root$/i }, { permissions: { $in: ['*', permission] } }, { level: { $gte: ADMIN_LEVEL } }]
  }).select('_id').lean();

  const departments = await Department.find({ status: 'active', permissions: permission }).select('name').lean();
  const departmentNames = departments.map(d => d.name);
  const employees = departmentNames.length > 0
    ? await Employee.find({
        user: { $ne: null },
        $or: [{ department: { $in: departmentNames } }, { departments: { $in: departmentNames } }]
      }).select('user').lean()
    : [];

  const users = await User.find({
    $or: [{ role: { $in: roles.map(r => r._id) } }, { _id: { $in: employees.map(e => e.user) } }]
  }).select('_id').lean();
  return users.map(u => String(u._id));
};

/** Users who can approve budgets. */
export const findBudgetApproverIds = (): Promise<string[]> => findUserIdsWithPermission('budgets.approve');

/** Rooms that hear about a budget: administrators, its creator and everyone who can approve budgets. */
export const budgetAudienceRooms = async (budget: any): Promise<string[]> => {
  const ids = new Set(await findBudgetApproverIds());
  const creator = budget?.createdBy;
  if (creator) ids.add(String(creator._id ?? creator));
  return [ADMIN_ROOM, ...Array.from(ids).map(id => `user-${id}`)];
};

/** Emits a budget event to the budget's audience. Accepts a budget document or a budget id. */
export const emitToBudgetAudience = async (budgetOrId: any, event: string, payload: any): Promise<void> => {
  const server = getIo();
  if (!server) return;
  try {
    const budget = budgetOrId && typeof budgetOrId === 'object' && 'createdBy' in budgetOrId
      ? budgetOrId
      : await Budget.findById(budgetOrId).select('createdBy').lean();
    server.to(await budgetAudienceRooms(budget)).emit(event, payload);
  } catch (error: any) {
    logger.error('Budget event emit failed', { event, message: error?.message });
  }
};

export const emitBudgetCreated = (budgetId: string) => {
  void emitToBudgetAudience(budgetId, 'budget:created', { budgetId });
};

export const emitBudgetUpdated = (budgetId: string) => {
  void emitToBudgetAudience(budgetId, 'budget:updated', { budgetId });
};

export const emitBudgetDeleted = (budgetId: string) => {
  void emitToBudgetAudience(budgetId, 'budget:deleted', { budgetId });
};

export const emitBudgetApproved = (budgetId: string) => {
  void emitToBudgetAudience(budgetId, 'budget:approved', { budgetId });
};

export const emitBudgetRejected = (budgetId: string) => {
  void emitToBudgetAudience(budgetId, 'budget:rejected', { budgetId });
};

export const emitBudgetStatusChanged = (budgetId: string, status: string) => {
  void emitToBudgetAudience(budgetId, 'budget:status-changed', { budgetId, status });
};
