/**
 * Data migration: copy Employee.phone to User.phone (E.164) so staff can sign in with phone + OTP.
 * Only fills users that have no phone yet and never overwrites. Safe to re-run.
 * Numbers shared by several employees, invalid numbers and numbers already used by
 * another user are skipped and listed (employee IDs, masked numbers) for HR to fix.
 *
 * Run with:
 *   npx ts-node --transpile-only src/scripts/backfillUserPhones.ts --dry-run
 *   npx ts-node --transpile-only src/scripts/backfillUserPhones.ts
 *
 * Reads MONGO_URI from the environment.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { logger } from '../utils/logger';
import { normalizePhone, maskPhone } from '../utils/phone';

dotenv.config();

const DRY_RUN = process.argv.includes('--dry-run');

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    logger.error('MONGO_URI is required');
    process.exit(1);
  }
  await mongoose.connect(uri);
  const db = mongoose.connection.db;
  logger.info(`Connected to ${db.databaseName}. DRY_RUN=${DRY_RUN}`);

  const users = await db.collection('users').find({}, { projection: { phone: 1 } }).toArray();
  const userPhone = new Map(users.map(u => [u._id.toString(), u.phone as string | undefined]));
  const phoneOwner = new Map<string, string>();
  for (const u of users) if (u.phone) phoneOwner.set(u.phone, u._id.toString());

  const employees = await db.collection('employees')
    .find({ user: { $exists: true, $ne: null } }, { projection: { user: 1, phone: 1, employeeId: 1 } })
    .toArray();

  const counts = { linkedEmployees: employees.length, alreadySet: 0, missingUser: 0, invalid: 0, shared: 0, takenByOtherUser: 0, toSet: 0, written: 0, failed: 0 };
  const invalid: string[] = [];
  const shared: string[] = [];
  const taken: string[] = [];

  // phone -> employees claiming it
  const claims = new Map<string, { userId: string; employeeId: string }[]>();
  for (const e of employees) {
    const userId = e.user.toString();
    const employeeId = String(e.employeeId || e._id);
    if (!userPhone.has(userId)) { counts.missingUser++; continue; }
    if (userPhone.get(userId)) { counts.alreadySet++; continue; }
    const phone = normalizePhone(e.phone);
    if (!phone) { counts.invalid++; invalid.push(employeeId); continue; }
    claims.set(phone, [...(claims.get(phone) || []), { userId, employeeId }]);
  }

  const updates: { userId: string; phone: string }[] = [];
  for (const [phone, claimants] of claims) {
    const userIds = new Set(claimants.map(c => c.userId));
    if (userIds.size > 1) {
      counts.shared += claimants.length;
      shared.push(`${maskPhone(phone)}: ${claimants.map(c => c.employeeId).join(', ')}`);
      continue;
    }
    const [userId] = userIds;
    const owner = phoneOwner.get(phone);
    if (owner && owner !== userId) {
      counts.takenByOtherUser++;
      taken.push(`${maskPhone(phone)}: ${claimants[0].employeeId}`);
      continue;
    }
    updates.push({ userId, phone });
  }
  counts.toSet = updates.length;

  if (!DRY_RUN) {
    for (const { userId, phone } of updates) {
      try {
        const result = await db.collection('users').updateOne(
          { _id: new mongoose.Types.ObjectId(userId), phone: { $exists: false } },
          { $set: { phone } }
        );
        counts.written += result.modifiedCount;
      } catch (error: any) {
        counts.failed++;
        logger.error(`Could not set phone ${maskPhone(phone)} on user ${userId}: ${error.message}`);
      }
    }
  }

  logger.info(`Counts: ${JSON.stringify(counts)}`);
  if (invalid.length) logger.warn(`Invalid phone on employees: ${invalid.join(', ')}`);
  if (shared.length) logger.warn(`Same phone on several employees (not set):\n  ${shared.join('\n  ')}`);
  if (taken.length) logger.warn(`Phone already used by another user (not set):\n  ${taken.join('\n  ')}`);
  if (DRY_RUN) logger.info('DRY RUN: no writes performed. Re-run without --dry-run to apply.');

  await mongoose.disconnect();
  process.exit(0);
}

main().catch(async (error) => {
  logger.error(`backfillUserPhones failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});
