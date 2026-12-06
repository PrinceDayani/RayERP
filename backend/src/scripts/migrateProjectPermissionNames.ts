/**
 * Data migration: rewrite ProjectPermission.permissions to catalogue names the API checks.
 * project.edit becomes projects.edit, team.add / team.remove become projects.manage_team, and
 * names missing from the permission catalogue (the `permissions` collection) are dropped.
 * Records are kept even when left empty: any ProjectPermission record grants project access.
 * Safe to re-run.
 *
 * Run with:
 *   npx ts-node --transpile-only src/scripts/migrateProjectPermissionNames.ts --dry-run
 *   # drop --dry-run to apply
 *
 * Reads MONGO_URI from the environment.
 */
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { logger } from '../utils/logger';

dotenv.config();

const DRY_RUN = process.argv.includes('--dry-run');

const RENAMES: Record<string, string> = {
  'project.edit': 'projects.edit',
  'team.add': 'projects.manage_team',
  'team.remove': 'projects.manage_team'
};

async function run() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    logger.error('MONGO_URI is not set');
    process.exit(1);
  }

  await mongoose.connect(uri);
  const db = mongoose.connection;

  const catalogue = new Set<string>(
    (await db.collection('permissions').find({}, { projection: { name: 1 } }).toArray()).map(p => String(p.name))
  );
  if (catalogue.size === 0) {
    logger.error('The permissions collection is empty; start the API once to seed the catalogue, then re-run');
    await mongoose.disconnect();
    process.exit(1);
  }

  const counts = { scanned: 0, changed: 0, renamed: 0, dropped: 0, leftEmpty: 0 };
  const droppedNames = new Map<string, number>();

  const records = await db
    .collection('projectpermissions')
    .find({}, { projection: { _id: 1, project: 1, user: 1, permissions: 1 } })
    .toArray();

  for (const record of records) {
    counts.scanned++;
    const current: string[] = Array.isArray(record.permissions)
      ? record.permissions.filter((p: unknown): p is string => typeof p === 'string')
      : [];

    const next: string[] = [];
    for (const name of current) {
      const mapped = RENAMES[name] ?? name;
      if (mapped !== name) counts.renamed++;
      if (catalogue.has(mapped)) {
        next.push(mapped);
      } else {
        counts.dropped++;
        droppedNames.set(mapped, (droppedNames.get(mapped) || 0) + 1);
      }
    }

    const deduped = Array.from(new Set(next));
    const original = Array.isArray(record.permissions) ? record.permissions : [];
    const unchanged = deduped.length === original.length && deduped.every((p, i) => p === original[i]);
    if (unchanged) continue;

    counts.changed++;
    if (deduped.length === 0) counts.leftEmpty++;
    logger.info('ProjectPermission rewrite', {
      id: String(record._id),
      project: String(record.project),
      before: original,
      after: deduped
    });
    if (!DRY_RUN) {
      await db.collection('projectpermissions').updateOne({ _id: record._id }, { $set: { permissions: deduped } });
    }
  }

  logger.info('ProjectPermission name migration summary', {
    dryRun: DRY_RUN,
    ...counts,
    droppedNames: Object.fromEntries(droppedNames)
  });
  if (DRY_RUN) logger.info('DRY RUN: no writes performed. Re-run without --dry-run to apply.');

  await mongoose.disconnect();
  process.exit(0);
}

run().catch(err => {
  logger.error('ProjectPermission name migration failed', { message: err?.message });
  process.exit(1);
});
