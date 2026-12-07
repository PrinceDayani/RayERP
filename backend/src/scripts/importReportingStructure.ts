/**
 * Data import: reporting lines, tiers and designations from the org chart (org-data.json).
 * Each chart node is matched to an active Employee by name, then for every matched node:
 *   Employee.manager  = the matched Employee of the node's parent (unset when the parent is not matched)
 *   Employee.tier     = from the node level (director/management -> management, office -> office,
 *                       leader -> team_leader, member -> team_member)
 *   Employee.position = the node designation, when it is not empty
 * Only fields that differ are written, so a second run changes nothing. Dotted reporting lines are
 * reported but not stored. `--map <nodeId>=<employeeId code>` (repeatable) pairs a node by hand,
 * for names the automatic matching leaves unmatched or ambiguous; atul=EMP0033 is applied by default
 * when that employee exists.
 *
 * --create-missing     Each unmatched sheet person (nodes marked notInSheet excluded) gets an active
 *                      Employee and a linked, unclaimed User (Pending role, inactive, a random password
 *                      nobody knows, placeholder email) so they can join through Ray Site. Matching then
 *                      runs again so reporting lines to and from them are set in the same run. Nobody is
 *                      created when an Employee with exactly that name exists in any status.
 * --deactivate-missing Active employees the sheet does not list have left: Employee and User become
 *                      inactive and the phone lock is cleared. Root accounts are never touched;
 *                      admin accounts (level 80+, wildcard, or an "admin" role name) are skipped
 *                      unless --include-admins is also given.
 *
 * Run with:
 *   npx ts-node --transpile-only src/scripts/importReportingStructure.ts --file <org-data.json> --dry-run
 *   npx ts-node --transpile-only src/scripts/importReportingStructure.ts --file <org-data.json> [--map atul=EMP0033] [--create-missing] [--deactivate-missing [--include-admins]]
 *
 * Reads MONGO_URI from the environment.
 */
import fs from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';
import mongoose from 'mongoose';
import dotenv from 'dotenv';
import Employee, { EmployeeTier } from '../modules/hr/employees/Employee';
import User from '../models/User';
import { Role } from '../models/Role';
import { logger } from '../utils/logger';

dotenv.config();

const DRY_RUN = process.argv.includes('--dry-run');
const CREATE_MISSING = process.argv.includes('--create-missing');
const DEACTIVATE_MISSING = process.argv.includes('--deactivate-missing');
const INCLUDE_ADMINS = process.argv.includes('--include-admins');
// Confirmed by the owner: the chart's Director "Atulbhai" is employee EMP0033.
const DEFAULT_PAIRS = [{ nodeId: 'atul', code: 'EMP0033' }];
// Unclaimable address for accounts created here; the person replaces it when they join.
const PLACEHOLDER_EMAIL_DOMAIN = 'join.rayinfra.in';
const fileIndex = process.argv.indexOf('--file');
const FILE = fileIndex >= 0 ? process.argv[fileIndex + 1] : undefined;
const MANUAL_PAIRS = process.argv
  .flatMap((arg, i) => (arg === '--map' ? [process.argv[i + 1] ?? ''] : []))
  .map(pair => pair.split('='))
  .map(([nodeId, code]) => ({ nodeId: nodeId?.trim(), code: code?.trim() }));

// A fuzzy match below this is not trusted; a runner-up this close to the best makes it ambiguous.
const FUZZY_THRESHOLD = 0.8;
// Looser bar for the "possible match" hint shown against unmatched nodes (never applied).
const HINT_THRESHOLD = 0.75;
const AMBIGUITY_MARGIN = 0.05;

const TIER_BY_LEVEL: Record<string, EmployeeTier> = {
  director: 'management',
  management: 'management',
  office: 'office',
  leader: 'team_leader',
  member: 'team_member'
};

interface OrgNode {
  id: string;
  name: string;
  designation?: string;
  location?: string;
  project?: string;
  parent: string | null;
  dotted?: string;
  level: string;
  notInSheet: boolean;
}

interface Person {
  _id: string;
  employeeId: string;
  name: string;
  status: string;
  tokens: string[];
  userId?: string;
  manager?: string;
  tier?: string;
  position?: string;
  planned?: boolean;
}

interface PlannedEmployee {
  node: OrgNode;
  person: Person;
  userId: mongoose.Types.ObjectId;
  firstName: string;
  lastName: string;
  email: string;
}

type MatchKind = 'manual' | 'exact' | 'exact_extra_token' | 'fuzzy';
interface Match {
  person: Person;
  kind: MatchKind;
  score: number;
}

const tokensOf = (name: string): string[] =>
  name.toLowerCase().normalize('NFKD').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);

const levenshtein = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const current = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = current;
    }
  }
  return row[b.length];
};

// Same token 1; an initial against a name 0.6; a name against its longer form (Hiren / Hirenkumar,
// Dhaval / Dhavalbhai) 0.9; otherwise spelling similarity when close enough.
const tokenSimilarity = (a: string, b: string): number => {
  if (a === b) return 1;
  if (a.length === 1 || b.length === 1) return a[0] === b[0] ? 0.6 : 0;
  const [shorter, longer] = a.length <= b.length ? [a, b] : [b, a];
  if (shorter.length >= 3 && longer.startsWith(shorter)) return 0.9;
  const ratio = 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  return ratio >= 0.75 ? ratio : 0;
};

// Best one-to-one pairing of the shorter name's tokens with the longer name's (names have few tokens).
const bestPairing = (shorter: string[], longer: string[]): number => {
  let best = 0;
  const walk = (index: number, used: Set<number>, total: number) => {
    if (index === shorter.length) {
      best = Math.max(best, total);
      return;
    }
    for (let j = 0; j < longer.length; j++) {
      if (used.has(j)) continue;
      used.add(j);
      walk(index + 1, used, total + tokenSimilarity(shorter[index], longer[j]));
      used.delete(j);
    }
  };
  walk(0, new Set(), 0);
  return best;
};

const sameTokens = (a: string[], b: string[]) => a.length === b.length && [...a].sort().join(' ') === [...b].sort().join(' ');

const isSubsetWithOneExtra = (a: string[], b: string[]) => {
  const [small, large] = a.length < b.length ? [a, b] : [b, a];
  if (large.length - small.length !== 1 || small.length < 2) return false;
  const pool = [...large];
  return small.every(token => {
    const at = pool.indexOf(token);
    if (at < 0) return false;
    pool.splice(at, 1);
    return true;
  });
};

/**
 * Compares a sheet name with an Employee name as token sets, ignoring word order and punctuation.
 * exact: the same words. exact_extra_token: the same words plus one more on one side (usually the
 * father's name). fuzzy: a scored pairing that tolerates initials, suffixes like -bhai / -kumar and
 * small spelling differences; single-word names only ever match exactly.
 */
const compare = (sheet: string[], person: string[]): { kind: MatchKind; score: number } | null => {
  if (sameTokens(sheet, person)) return { kind: 'exact', score: 1 };
  if (isSubsetWithOneExtra(sheet, person)) return { kind: 'exact_extra_token', score: 1 };
  const [shorter, longer] = sheet.length <= person.length ? [sheet, person] : [person, sheet];
  if (shorter.length < 2) return null;
  const extra = Math.max(0, longer.length - shorter.length - 1);
  const score = bestPairing(shorter, longer) / shorter.length - 0.05 * extra;
  return score >= FUZZY_THRESHOLD ? { kind: 'fuzzy', score: Math.round(score * 100) / 100 } : null;
};

const rank = (kind: MatchKind) => ({ manual: 4, exact: 3, exact_extra_token: 2, fuzzy: 1 })[kind];
const better = (a: { kind: MatchKind; score: number }, b: { kind: MatchKind; score: number }) =>
  rank(a.kind) - rank(b.kind) || a.score - b.score;

const candidatesFor = (node: OrgNode, people: Person[]): Match[] => {
  const sheet = tokensOf(node.name);
  return people
    .map(person => ({ person, result: compare(sheet, person.tokens) }))
    .filter((c): c is { person: Person; result: { kind: MatchKind; score: number } } => c.result !== null)
    .map(c => ({ person: c.person, ...c.result }))
    .sort((a, b) => better(b, a));
};

// Best loose resemblance among people, single-word names included, for the unmatched report.
const hintFor = (node: OrgNode, people: Person[]): { person: Person; score: number } | undefined => {
  const sheet = tokensOf(node.name);
  let hint: { person: Person; score: number } | undefined;
  for (const person of people) {
    if (person.tokens.length === 0) continue;
    const [shorter, longer] = sheet.length <= person.tokens.length ? [sheet, person.tokens] : [person.tokens, sheet];
    const score = Math.round((bestPairing(shorter, longer) / shorter.length) * 100) / 100;
    if (score >= HINT_THRESHOLD && (!hint || score > hint.score)) hint = { person, score };
  }
  return hint;
};

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : undefined);

const loadNodes = (file: string): OrgNode[] => {
  const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(parsed?.nodes)) throw new Error('org-data.json must contain a nodes array');
  return parsed.nodes.map((node: any, index: number) => {
    if (typeof node?.id !== 'string' || typeof node?.name !== 'string' || !node.name.trim()) {
      throw new Error(`Node ${index} has no id or name`);
    }
    return {
      id: node.id,
      name: node.name.trim().replace(/\s+/g, ' '),
      designation: text(node.designation),
      location: text(node.location),
      project: text(node.project),
      parent: typeof node.parent === 'string' ? node.parent : null,
      dotted: typeof node.dotted === 'string' ? node.dotted : undefined,
      level: String(node.level),
      notInSheet: node.notInSheet === true
    };
  });
};

interface MatchResult {
  chosen: Map<string, Match>;
  ambiguous: { node: OrgNode; options: Match[] }[];
  unmatched: { node: OrgNode; hint?: { person: Person; score: number } }[];
  conflicts: string[];
}

// Hand pairings first, then the best active Employee per node; an Employee claimed by several nodes
// stays with the clearly better match, and a tie keeps neither.
const matchNodes = (
  nodes: OrgNode[],
  everyone: Person[],
  pairs: { nodeId: string; person: Person }[]
): MatchResult => {
  const active = everyone.filter(p => p.status === 'active');
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  const chosen = new Map<string, Match>();
  pairs.forEach(({ nodeId, person }) => chosen.set(nodeId, { person, kind: 'manual', score: 1 }));

  const ambiguous: MatchResult['ambiguous'] = [];
  const unmatched: MatchResult['unmatched'] = [];
  for (const node of nodes) {
    if (chosen.has(node.id)) continue;
    const candidates = candidatesFor(node, active);
    if (candidates.length === 0) {
      unmatched.push({ node, hint: hintFor(node, everyone) });
      continue;
    }
    const [best, runnerUp] = candidates;
    if (runnerUp && rank(runnerUp.kind) === rank(best.kind) && best.score - runnerUp.score < AMBIGUITY_MARGIN) {
      ambiguous.push({ node, options: candidates.slice(0, 4) });
      continue;
    }
    chosen.set(node.id, best);
  }

  const nodesByPerson = new Map<string, string[]>();
  for (const [nodeId, match] of chosen) {
    nodesByPerson.set(match.person._id, [...(nodesByPerson.get(match.person._id) ?? []), nodeId]);
  }
  const conflicts: string[] = [];
  for (const [, nodeIds] of nodesByPerson) {
    if (nodeIds.length < 2) continue;
    const ranked = nodeIds.map(id => ({ id, match: chosen.get(id)! })).sort((a, b) => better(b.match, a.match));
    const tie = better(ranked[0].match, ranked[1].match) === 0;
    const person = ranked[0].match.person;
    conflicts.push(`${person.name} [${person.employeeId}] matched by ${nodeIds.map(id => `${id} "${nodeById.get(id)!.name}"`).join(', ')}: ${tie ? 'tie, none kept' : `kept ${ranked[0].id}`}`);
    ranked.slice(tie ? 0 : 1).forEach(({ id }) => {
      ambiguous.push({ node: nodeById.get(id)!, options: [chosen.get(id)!] });
      chosen.delete(id);
    });
  }
  return { chosen, ambiguous, unmatched, conflicts };
};

// Codes continue the hand-entered style EMP-<MON>-<NNN>: the month the record is added and the next
// number of the shared sequence (EMP-STF / EMP-JUL / EMP-OCT ...; EMP-IMP keeps its own).
const codeAllocator = (taken: Set<string>) => {
  const month = new Date()
    .toLocaleString('en-US', { month: 'short', timeZone: process.env.APP_TIMEZONE || 'Asia/Kolkata' })
    .toUpperCase();
  let seq = Math.max(
    0,
    ...[...taken].map(code => code.match(/^EMP-(?!IMP-)[A-Z]{3}-(\d{3,})$/)?.[1]).filter(Boolean).map(Number)
  );
  return () => {
    let code: string;
    do {
      seq++;
      code = `EMP-${month}-${String(seq).padStart(3, '0')}`;
    } while (taken.has(code));
    taken.add(code);
    return code;
  };
};

async function main() {
  if (!FILE) {
    logger.error('Usage: importReportingStructure.ts --file <org-data.json> [--dry-run] [--map node=EMPCODE] [--create-missing] [--deactivate-missing [--include-admins]]');
    process.exit(1);
  }
  const uri = process.env.MONGO_URI;
  if (!uri) {
    logger.error('MONGO_URI is required');
    process.exit(1);
  }
  const nodes = loadNodes(path.resolve(FILE));
  const nodeById = new Map(nodes.map(node => [node.id, node]));

  // Index and collection management belongs to the server; this script only reads and updates.
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  logger.info(`Connected to ${mongoose.connection.db.databaseName}. DRY_RUN=${DRY_RUN} CREATE_MISSING=${CREATE_MISSING} DEACTIVATE_MISSING=${DEACTIVATE_MISSING}. ${nodes.length} chart nodes.`);

  const employees = await Employee.find({})
    .select('employeeId firstName lastName status manager tier position user')
    .lean();
  const everyone: Person[] = employees.map(e => {
    const name = `${e.firstName ?? ''} ${e.lastName ?? ''}`.replace(/\s+/g, ' ').trim();
    return {
      _id: String(e._id),
      employeeId: e.employeeId,
      name,
      status: e.status,
      tokens: tokensOf(name),
      userId: e.user ? String(e.user) : undefined,
      manager: e.manager ? String(e.manager) : undefined,
      tier: e.tier,
      position: e.position
    };
  });
  const personById = new Map(everyone.map(p => [p._id, p]));
  const personByCode = new Map(everyone.map(p => [p.employeeId, p]));

  // Hand pairings: --map, plus the defaults when their employee exists and the node is not mapped already.
  const explicitNodes = new Set(MANUAL_PAIRS.map(p => p.nodeId));
  const defaults = DEFAULT_PAIRS.filter(p => !explicitNodes.has(p.nodeId) && nodeById.has(p.nodeId) && personByCode.has(p.code));
  const pairs = [...MANUAL_PAIRS, ...defaults].map(({ nodeId, code }) => {
    const person = code ? personByCode.get(code) : undefined;
    if (!nodeId || !nodeById.has(nodeId) || !person) {
      logger.error(`--map ${nodeId}=${code}: unknown node or employee id`);
      process.exit(1);
    }
    return { nodeId, person: person! };
  });
  defaults.forEach(p => logger.info(`Default pairing applied: ${p.nodeId}=${p.code}`));

  // 1. First pass against the employees that exist.
  const firstPass = matchNodes(nodes, everyone, pairs);

  // 2. People to create: unmatched sheet staff with no Employee of exactly that name in any status.
  const planned: PlannedEmployee[] = [];
  const notCreated: string[] = [];
  let pendingRoleId: mongoose.Types.ObjectId | undefined;
  if (CREATE_MISSING) {
    const pendingRole = await Role.findOne({ name: 'Pending' }).select('_id').lean();
    pendingRoleId = pendingRole?._id as mongoose.Types.ObjectId | undefined;
    if (!pendingRoleId) {
      logger.error('The Pending role does not exist; --create-missing needs it for the new accounts.');
      process.exit(1);
    }
    const nextCode = codeAllocator(new Set(everyone.map(p => p.employeeId)));
    for (const { node } of firstPass.unmatched) {
      if (node.notInSheet) {
        notCreated.push(`  ${node.id} "${node.name}": not a staff-register entry (notInSheet)`);
        continue;
      }
      const sameName = everyone.find(p => sameTokens(p.tokens, tokensOf(node.name)));
      if (sameName) {
        notCreated.push(`  ${node.id} "${node.name}": ${sameName.name} [${sameName.employeeId}] already exists with status ${sameName.status}`);
        continue;
      }
      if (node.name.length > 50) {
        notCreated.push(`  ${node.id} "${node.name}": name longer than the 50 characters a User name allows`);
        continue;
      }
      const code = nextCode();
      // Split like the staff-register import: first word, then the rest.
      const [firstName, ...rest] = node.name.split(' ');
      const person: Person = {
        _id: String(new mongoose.Types.ObjectId()),
        employeeId: code,
        name: node.name,
        status: 'active',
        tokens: tokensOf(node.name),
        planned: true
      };
      planned.push({
        node,
        person,
        userId: new mongoose.Types.ObjectId(),
        firstName,
        lastName: rest.join(' '),
        email: `pending.${code.toLowerCase()}@${PLACEHOLDER_EMAIL_DOMAIN}`
      });
      everyone.push(person);
      personById.set(person._id, person);
    }
  }

  // 3. Second pass, the new people included, so reporting lines to and from them are set too.
  const { chosen, ambiguous, unmatched, conflicts } = planned.length > 0 ? matchNodes(nodes, everyone, pairs) : firstPass;

  // 4. Changes per matched node.
  const counts = {
    nodes: nodes.length,
    manual: 0,
    exact: 0,
    exactExtraToken: 0,
    fuzzy: 0,
    ambiguous: ambiguous.length,
    unmatchedFirstPass: firstPass.unmatched.length,
    unmatched: unmatched.length,
    toCreate: planned.length,
    notCreated: notCreated.length,
    unknownLevel: 0,
    employeesToUpdate: 0,
    unchanged: 0,
    managerSet: 0,
    managerUnset: 0,
    managerUnsetParentUnmatched: 0,
    tierChanges: 0,
    positionChanges: 0,
    dottedLinesNotStored: nodes.filter(n => n.dotted).length,
    toDeactivate: 0,
    deactivateSkippedRoot: 0,
    deactivateSkippedAdmin: 0,
    created: 0,
    written: 0,
    deactivated: 0,
    failed: 0
  };
  const nameOf = (id?: string) => (id ? `${personById.get(id)?.name ?? 'unknown'} [${personById.get(id)?.employeeId ?? id}]` : '(none)');

  const fuzzyLines: string[] = [];
  const changeLines: string[] = [];
  const updates: { id: string; set: Record<string, unknown>; unset: Record<string, 1> }[] = [];

  for (const node of nodes) {
    const match = chosen.get(node.id);
    if (!match) continue;
    if (match.kind === 'manual') counts.manual++;
    else if (match.kind === 'exact') counts.exact++;
    else if (match.kind === 'exact_extra_token') counts.exactExtraToken++;
    else {
      counts.fuzzy++;
      fuzzyLines.push(`  ${node.id} "${node.name}" -> ${match.person.name} [${match.person.employeeId}] score ${match.score}`);
    }

    const tier = TIER_BY_LEVEL[node.level];
    if (!tier) {
      counts.unknownLevel++;
      logger.warn(`Node ${node.id} "${node.name}" has unknown level "${node.level}"; tier left unchanged`);
    }
    const person = match.person;
    const parentMatch = node.parent ? chosen.get(node.parent) : undefined;
    const manager = parentMatch && parentMatch.person._id !== person._id ? parentMatch.person._id : undefined;

    const set: Record<string, unknown> = {};
    const unset: Record<string, 1> = {};
    const notes: string[] = [];
    if ((person.manager ?? '') !== (manager ?? '')) {
      if (manager) {
        set.manager = new mongoose.Types.ObjectId(manager);
        counts.managerSet++;
      } else {
        unset.manager = 1;
        counts.managerUnset++;
        if (node.parent) counts.managerUnsetParentUnmatched++;
      }
      const why = !manager && node.parent ? ` (parent ${node.parent} "${nodeById.get(node.parent)?.name ?? 'missing'}" not matched)` : '';
      notes.push(`manager ${nameOf(person.manager)} -> ${nameOf(manager)}${why}`);
    }
    if (tier && person.tier !== tier) {
      set.tier = tier;
      counts.tierChanges++;
      notes.push(`tier ${person.tier ?? '(none)'} -> ${tier}`);
    }
    if (node.designation && person.position !== node.designation) {
      set.position = node.designation;
      counts.positionChanges++;
      notes.push(`position "${person.position ?? ''}" -> "${node.designation}"`);
    }

    if (notes.length === 0) {
      counts.unchanged++;
      continue;
    }
    counts.employeesToUpdate++;
    changeLines.push(`  ${person.name} [${person.employeeId}]${person.planned ? ' (new)' : ''} (node ${node.id}): ${notes.join('; ')}`);
    updates.push({ id: person._id, set, unset });
  }

  // 5. Active employees the chart does not list.
  const matchedPeople = new Set([...chosen.values()].map(m => m.person._id));
  const notInSheet = everyone
    .filter(p => p.status === 'active' && !p.planned && !matchedPeople.has(p._id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const accounts = await User.find({ _id: { $in: notInSheet.map(p => p.userId).filter(Boolean) } })
    .select('status role lastLogin +boundDeviceId')
    .populate('role', 'name level permissions')
    .lean();
  const accountById = new Map(accounts.map(a => [String(a._id), a]));
  const deactivations: { person: Person; userId?: string }[] = [];
  const notInSheetLines = notInSheet.map(person => {
    const account = person.userId ? accountById.get(person.userId) : undefined;
    const role = account?.role as { name?: string; level?: number; permissions?: string[] } | undefined;
    const root = role?.name?.toLowerCase() === 'root';
    const privileged =
      (role?.level ?? 0) >= 80 || !!role?.permissions?.includes('*') || /admin/i.test(role?.name ?? '');
    const lastLogin = account?.lastLogin ? new Date(account.lastLogin).toISOString().slice(0, 10) : 'never';
    const describe = `  ${person.name} [${person.employeeId}] user ${account ? `${account.status ?? 'active'}, role ${role?.name ?? 'none'}, last sign-in ${lastLogin}, phone lock ${account.boundDeviceId ? 'set' : 'none'}` : 'missing'}`;
    if (!DEACTIVATE_MISSING) return describe;
    if (root) {
      counts.deactivateSkippedRoot++;
      return `${describe}: skipped, Root account`;
    }
    if (privileged && !INCLUDE_ADMINS) {
      counts.deactivateSkippedAdmin++;
      return `${describe}: SKIPPED, admin role (pass --include-admins to deactivate)`;
    }
    deactivations.push({ person, userId: account ? person.userId : undefined });
    return `${describe}: employee -> inactive${account ? ', user -> inactive, phone lock cleared' : ''}`;
  });
  counts.toDeactivate = deactivations.length;

  // 6. Report.
  logger.info(`Summary: ${JSON.stringify(counts)}`);
  if (planned.length > 0) {
    logger.info(`First pass: ${firstPass.chosen.size} matched, ${firstPass.unmatched.length} unmatched. Second pass with the ${planned.length} new employees: ${chosen.size} matched, ${unmatched.length} unmatched.`);
  }
  logger.info(`Fuzzy matches (${fuzzyLines.length}):\n${fuzzyLines.join('\n') || '  none'}`);
  logger.info(`Ambiguous nodes, not updated (${ambiguous.length}):\n${ambiguous.map(({ node, options }) =>
    `  ${node.id} "${node.name}": ${options.map(o => `${o.person.name} [${o.person.employeeId}] ${o.kind} ${o.score}`).join(' | ')}`
  ).join('\n') || '  none'}`);
  logger.info(`Employees matched by more than one node (${conflicts.length}):\n${conflicts.map(c => `  ${c}`).join('\n') || '  none'}`);
  logger.info(`Unmatched nodes (${unmatched.length}):\n${unmatched.map(({ node, hint }) =>
    `  ${node.id} "${node.name}" (${node.designation || 'no designation'})${hint ? ` - possible: ${hint.person.name} [${hint.person.employeeId}] ${hint.person.status}, score ${hint.score} (not applied; pair with --map ${node.id}=${hint.person.employeeId})` : ''}`
  ).join('\n') || '  none'}`);
  if (CREATE_MISSING) {
    logger.info(`Employees${DRY_RUN ? ' that would be' : ''} created (${planned.length}), each with an inactive Pending-role User:\n${planned.map(p =>
      `  ${p.person.employeeId} ${p.firstName} | ${p.lastName} (node ${p.node.id}) position "${p.node.designation ?? ''}", location "${p.node.location ?? ''}", project "${p.node.project ?? ''}", email ${p.email}`
    ).join('\n') || '  none'}`);
    logger.info(`Unmatched nodes not created (${notCreated.length}):\n${notCreated.join('\n') || '  none'}`);
  }
  logger.info(`Changes${DRY_RUN ? ' that would be made' : ''} (${changeLines.length}):\n${changeLines.join('\n') || '  none'}`);
  logger.info(`Active employees not in the chart (${notInSheet.length})${DEACTIVATE_MISSING ? '' : ' (pass --deactivate-missing to deactivate)'}:\n${notInSheetLines.join('\n') || '  none'}`);

  if (DRY_RUN) {
    logger.info('Dry run: nothing written.');
    await mongoose.disconnect();
    return;
  }

  // 7. Write: new accounts first, so reporting lines can point at them, then updates, then leavers.
  for (const p of planned) {
    try {
      await User.create({
        _id: p.userId,
        name: p.node.name,
        email: p.email,
        // Required by the model; nobody knows it. The person sets their own when they join.
        password: randomBytes(32).toString('hex'),
        role: pendingRoleId,
        status: 'inactive'
      });
      try {
        await Employee.create({
          _id: p.person._id,
          employeeId: p.person.employeeId,
          firstName: p.firstName,
          lastName: p.lastName,
          email: p.email,
          // Required by the model and not in the chart: the day the record is added, as the staff
          // register import does for hires without a joining date.
          hireDate: new Date(),
          status: 'active',
          workLocation: p.node.location,
          projectAssignment: p.node.project,
          user: p.userId
        });
      } catch (error) {
        await User.deleteOne({ _id: p.userId });
        throw error;
      }
      counts.created++;
    } catch (error: any) {
      counts.failed++;
      logger.error(`Creating ${p.node.name} (${p.person.employeeId}) failed: ${error.message}`);
      // Reporting lines must not point at an Employee that was not created.
      for (let i = updates.length - 1; i >= 0; i--) {
        if (updates[i].id === p.person._id || String(updates[i].set.manager ?? '') === p.person._id) updates.splice(i, 1);
      }
    }
  }
  for (const update of updates) {
    const change: Record<string, unknown> = {};
    if (Object.keys(update.set).length > 0) change.$set = update.set;
    if (Object.keys(update.unset).length > 0) change.$unset = update.unset;
    try {
      await Employee.updateOne({ _id: update.id }, change, { runValidators: true });
      counts.written++;
    } catch (error: any) {
      counts.failed++;
      logger.error(`Update failed for ${nameOf(update.id)}: ${error.message}`);
    }
  }
  for (const { person, userId } of deactivations) {
    try {
      await Employee.updateOne({ _id: person._id }, { $set: { status: 'inactive' } });
      if (userId) {
        await User.updateOne({ _id: userId }, { $set: { status: 'inactive' }, $unset: { boundDeviceId: 1, deviceBoundAt: 1 } });
      }
      counts.deactivated++;
    } catch (error: any) {
      counts.failed++;
      logger.error(`Deactivating ${nameOf(person._id)} failed: ${error.message}`);
    }
  }
  logger.info(`Created: ${counts.created}, updated: ${counts.written}, deactivated: ${counts.deactivated}, failed: ${counts.failed}`);

  await mongoose.disconnect();
}

main().catch(async error => {
  logger.error(`Reporting-structure import failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});
