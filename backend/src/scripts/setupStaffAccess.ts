/**
 * Data repair: give staff working access.
 *
 * 1. Role levels: Super Admin and Admin sat at 50 and 1, below the administrator level (80) that
 *    admin-only checks use, and Manager sat at 1 like Employee.
 * 2. The Employee role is exactly a self-service baseline, so staff without a department can still
 *    mark attendance and apply for leave from the field app. Run migratePermissionNames first.
 * 3. Users still on the Pending role whose linked Employee record is active are moved to the
 *    Employee role and activated. Self-signups awaiting approval (pending_approval) and users
 *    without an active Employee record are left alone.
 *
 * Idempotent. Run with:
 *   npx ts-node --transpile-only src/scripts/setupStaffAccess.ts --dry-run
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { logger } from '../utils/logger';

dotenv.config();

const DRY_RUN = process.argv.includes('--dry-run');
// Roles only: people now join through the app and are activated when their claim is approved
const ROLES_ONLY = process.argv.includes('--roles-only');

const ROLE_LEVELS: Record<string, number> = { 'Super Admin': 90, Admin: 80, Manager: 60 };
const EMPLOYEE_BASELINE = ['dashboard.view', 'projects.view', 'tasks.view', 'attendance.mark', 'leaves.apply'];

async function run() {
  const uri = process.env.MONGO_URI;
  if (!uri) throw new Error('MONGO_URI is not set');
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  const roles = db.collection('roles');
  const users = db.collection('users');
  const employees = db.collection('employees');

  for (const [name, level] of Object.entries(ROLE_LEVELS)) {
    const role = await roles.findOne({ name });
    if (!role) {
      logger.warn(`role ${name} not found`);
      continue;
    }
    if (role.level === level) continue;
    logger.info(`role ${name}: level ${role.level} -> ${level}`);
    if (!DRY_RUN) await roles.updateOne({ _id: role._id }, { $set: { level } });
  }

  const employeeRole = await roles.findOne({ name: 'Employee' });
  const pendingRole = await roles.findOne({ name: 'Pending' });
  if (!employeeRole || !pendingRole) throw new Error('Employee or Pending role missing');

  // Exactly the baseline: anything more (contacts, reports) comes from the user's department
  const current: string[] = Array.isArray(employeeRole.permissions) ? employeeRole.permissions : [];
  if (JSON.stringify([...current].sort()) !== JSON.stringify([...EMPLOYEE_BASELINE].sort())) {
    logger.info(`role Employee: permissions ${JSON.stringify(current)} -> ${JSON.stringify(EMPLOYEE_BASELINE)}`);
    if (!DRY_RUN) await roles.updateOne({ _id: employeeRole._id }, { $set: { permissions: EMPLOYEE_BASELINE } });
  }

  if (ROLES_ONLY) {
    if (DRY_RUN) logger.info('DRY RUN: no writes performed.');
    await mongoose.disconnect();
    return;
  }

  const pendingUsers = await users
    .find({ role: pendingRole._id, status: { $ne: 'pending_approval' } }, { projection: { _id: 1, status: 1 } })
    .toArray();
  const activeEmployeeUsers = new Set(
    (await employees
      .find({ user: { $in: pendingUsers.map(u => u._id) }, status: 'active' }, { projection: { user: 1 } })
      .toArray()).map(e => String(e.user))
  );
  const toActivate = pendingUsers.filter(u => activeEmployeeUsers.has(String(u._id))).map(u => u._id);

  logger.info(`pending users (excluding self-signups): ${pendingUsers.length}; with an active employee record: ${toActivate.length}`);
  if (toActivate.length > 0 && !DRY_RUN) {
    const result = await users.updateMany(
      { _id: { $in: toActivate }, role: pendingRole._id },
      { $set: { role: employeeRole._id, status: 'active' } }
    );
    logger.info(`moved to Employee and activated: ${result.modifiedCount}`);
  }

  if (DRY_RUN) logger.info('DRY RUN: no writes performed. Re-run without --dry-run to apply.');
  await mongoose.disconnect();
}

run().catch(error => {
  logger.error('setupStaffAccess failed', { message: error.message });
  process.exit(1);
});
