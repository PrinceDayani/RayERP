import { PipelineStage, Types } from 'mongoose';
import ComplianceInstrument, {
  GUARANTEE_TYPES,
  InstrumentKind,
  InstrumentStatus,
  InstrumentType,
  OPEN_STATUSES,
  TYPES_BY_KIND
} from './ComplianceInstrument';
import Tender from '../../models/Tender';
import Project from '../../models/Project';
import { jobPeriod } from '../../utils/jobLock';

export const DAY_MS = 24 * 60 * 60 * 1000;
export const ALERT_HORIZON_DAYS = 60;

// Calendar dates (issue, valid-till, claim end) are stored as UTC midnight of the day.
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-12-31" (or an ISO string starting with it) -> that day at UTC midnight; null if not a real date. */
export const parseDay = (value: unknown): Date | null => {
  if (typeof value !== 'string') return null;
  const day = value.trim().slice(0, 10);
  if (!day.match(DAY_PATTERN)) return null;
  const date = new Date(`${day}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== day ? null : date;
};

/** Today in APP_TIMEZONE, as UTC midnight to compare with stored dates. */
export const todayUtc = (): Date => new Date(`${jobPeriod('day')}T00:00:00.000Z`);

/** Whole days from today until [date]; negative once it has passed. */
export const daysUntil = (date: Date, today: Date = todayUtc()): number =>
  Math.floor((date.getTime() - today.getTime()) / DAY_MS);

export type RowSource = 'register' | 'tender';
export type TenderInstrument = 'emd' | 'performanceGuarantee';

/** One register line: a record of our own, or a tender's EMD / performance guarantee shown read-only. */
export interface RegisterRow {
  _id: Types.ObjectId | string;
  key: string;
  source: RowSource;
  type: InstrumentType;
  number: string;
  issuer: string;
  beneficiary?: string;
  amount?: number;
  currency: string;
  issueDate?: Date;
  validTill?: Date;
  claimPeriodEnd?: Date;
  status: InstrumentStatus;
  effectiveStatus: InstrumentStatus;
  project?: Types.ObjectId;
  tender?: Types.ObjectId;
  tenderInstrument?: TenderInstrument;
  /** How a tender's instrument was lodged (bank-guarantee, dd, fdr, online); register rows are BGs. */
  instrumentMode?: string;
  attachmentCount: number;
  extensionCount: number;
}

// A tender's EMD or performance guarantee, in register shape, unless a register record of the
// matching type is linked to that tender (then the record stands in for it).
const tenderInstrumentPipeline = (which: TenderInstrument): PipelineStage[] => {
  const field = which === 'emd' ? 'emd' : 'performanceGuarantee';
  const type: InstrumentType = which === 'emd' ? 'bid-security' : 'performance-bg';
  const notLodged = which === 'emd' ? 'exempted' : 'not-required';
  const released = which === 'emd' ? 'returned' : 'released';
  const key = { $concat: ['tender:', { $toString: '$_id' }, `:${which}`] };

  return [
    {
      $match: {
        direction: 'bidding',
        [`${field}.validTill`]: { $type: 'date' },
        [`${field}.mode`]: { $ne: notLodged },
        [`${field}.amount`]: { $gt: 0 }
      }
    },
    {
      $lookup: {
        from: ComplianceInstrument.collection.name,
        let: { tenderId: '$_id' },
        pipeline: [
          { $match: { $expr: { $and: [{ $eq: ['$tender', '$$tenderId'] }, { $eq: ['$type', type] }] } } },
          { $limit: 1 },
          { $project: { _id: 1 } }
        ],
        as: 'linked'
      }
    },
    { $match: { linked: { $size: 0 } } },
    {
      $project: {
        _id: key,
        key,
        source: { $literal: 'tender' },
        type: { $literal: type },
        number: { $ifNull: [`$${field}.instrumentRef`, ''] },
        issuer: { $ifNull: [`$${field}.issuingBank`, ''] },
        beneficiary: '$issuingAuthority.name',
        amount: `$${field}.amount`,
        currency: { $ifNull: ['$currency', 'INR'] },
        issueDate: `$${field}.submittedOn`,
        validTill: `$${field}.validTill`,
        status: {
          $switch: {
            branches: [
              { case: { $eq: [`$${field}.status`, released] }, then: 'released' },
              { case: { $eq: [`$${field}.status`, 'forfeited'] }, then: 'invoked' }
            ],
            default: 'active'
          }
        },
        project: '$project',
        tender: '$_id',
        tenderInstrument: { $literal: which },
        instrumentMode: `$${field}.mode`,
        attachmentCount: { $literal: 0 },
        extensionCount: { $literal: 0 }
      }
    }
  ];
};

/** Register records and tender instruments as one stream of RegisterRow, with effectiveStatus. */
const unifiedRows = (today: Date): PipelineStage[] => [
  {
    $project: {
      key: { $concat: ['register:', { $toString: '$_id' }] },
      source: { $literal: 'register' },
      type: 1,
      number: 1,
      issuer: 1,
      beneficiary: 1,
      amount: 1,
      currency: 1,
      issueDate: 1,
      validTill: 1,
      claimPeriodEnd: 1,
      status: 1,
      project: 1,
      tender: 1,
      attachmentCount: { $size: { $ifNull: ['$attachments', []] } },
      extensionCount: { $size: { $ifNull: ['$extensions', []] } }
    }
  },
  { $unionWith: { coll: Tender.collection.name, pipeline: tenderInstrumentPipeline('emd') as any[] } },
  { $unionWith: { coll: Tender.collection.name, pipeline: tenderInstrumentPipeline('performanceGuarantee') as any[] } },
  {
    // Still marked held but past its validity: expired (the daily job also stores this on records).
    $addFields: {
      effectiveStatus: {
        $cond: [
          {
            $and: [
              { $in: ['$status', ['active', 'extended']] },
              { $eq: [{ $type: '$validTill' }, 'date'] },
              { $lt: ['$validTill', today] }
            ]
          },
          'expired',
          '$status'
        ]
      }
    }
  }
];

export interface RegisterFilters {
  kind?: InstrumentKind;
  type?: InstrumentType;
  status?: InstrumentStatus;
  source?: RowSource;
  project?: Types.ObjectId;
  expiringWithin?: number;
  q?: string;
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const filterStage = (filters: RegisterFilters, today: Date): Record<string, unknown> => {
  const match: Record<string, any> = {};
  if (filters.type) match.type = filters.type;
  else if (filters.kind) match.type = { $in: TYPES_BY_KIND[filters.kind] };
  if (filters.status) match.effectiveStatus = filters.status;
  if (filters.source) match.source = filters.source;
  if (filters.project) match.project = filters.project;
  if (filters.expiringWithin !== undefined) {
    match.validTill = { $gte: today, $lte: new Date(today.getTime() + filters.expiringWithin * DAY_MS) };
    match.effectiveStatus = { $in: ['active', 'extended'] };
  }
  if (filters.q) {
    const pattern = new RegExp(escapeRegex(filters.q), 'i');
    match.$or = [{ number: pattern }, { issuer: pattern }, { beneficiary: pattern }];
  }
  return match;
};

// Rows without a validity date sort last.
const FAR_FUTURE = new Date('9999-12-31T00:00:00.000Z');

/** Project and tender names for the rows, keyed by id. */
const rowLabels = async (rows: RegisterRow[]) => {
  const ids = (field: 'project' | 'tender') =>
    Array.from(new Set(rows.map(row => row[field]).filter(Boolean).map(String)));
  const [projects, tenders] = await Promise.all([
    Project.find({ _id: { $in: ids('project') } }).select('name jobNumber').lean(),
    Tender.find({ _id: { $in: ids('tender') } }).select('tenderNumber title').lean()
  ]);
  return {
    projects: new Map(projects.map(p => [String(p._id), { _id: String(p._id), name: p.name, jobNumber: (p as any).jobNumber }])),
    tenders: new Map(tenders.map(t => [String(t._id), { _id: String(t._id), tenderNumber: t.tenderNumber, title: t.title }]))
  };
};

const presentRows = async (rows: RegisterRow[], today: Date) => {
  const labels = await rowLabels(rows);
  return rows.map(row => ({
    ...row,
    _id: String(row._id),
    daysLeft: row.validTill ? daysUntil(new Date(row.validTill), today) : null,
    project: row.project ? labels.projects.get(String(row.project)) ?? null : null,
    tender: row.tender ? labels.tenders.get(String(row.tender)) ?? null : null
  }));
};

/** One page of the register, soonest expiry first. */
export const listRegister = async (filters: RegisterFilters, page: number, limit: number) => {
  const today = todayUtc();
  const [result] = await ComplianceInstrument.aggregate([
    ...unifiedRows(today),
    { $match: filterStage(filters, today) },
    { $addFields: { sortDate: { $ifNull: ['$validTill', FAR_FUTURE] } } },
    { $sort: { sortDate: 1, key: 1 } },
    { $project: { sortDate: 0 } },
    { $facet: { rows: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: 'n' }] } }
  ]);
  const rows: RegisterRow[] = result?.rows ?? [];
  const total: number = result?.total?.[0]?.n ?? 0;
  return { rows: await presentRows(rows, today), total, page, limit, pages: Math.ceil(total / limit) };
};

const EXPIRY_BUCKETS = [
  { label: 'expired', max: -1 },
  { label: 'within7', max: 7 },
  { label: 'within15', max: 15 },
  { label: 'within30', max: 30 },
  { label: 'within60', max: 60 }
] as const;

/** BG exposure by bank, upcoming expiries and how many instruments are held vs released. */
export const registerDashboard = async () => {
  const today = todayUtc();
  const horizon = new Date(today.getTime() + ALERT_HORIZON_DAYS * DAY_MS);
  const daysLeft = { $floor: { $divide: [{ $subtract: ['$validTill', today] }, DAY_MS] } };

  const [result] = await ComplianceInstrument.aggregate([
    ...unifiedRows(today),
    {
      $facet: {
        exposureByBank: [
          {
            $match: {
              type: { $in: GUARANTEE_TYPES },
              effectiveStatus: { $in: OPEN_STATUSES },
              $or: [{ source: 'register' }, { instrumentMode: 'bank-guarantee' }]
            }
          },
          {
            $group: {
              _id: { $toLower: { $trim: { input: { $ifNull: ['$issuer', ''] } } } },
              bank: { $first: '$issuer' },
              amount: { $sum: { $ifNull: ['$amount', 0] } },
              count: { $sum: 1 }
            }
          },
          { $sort: { amount: -1 } },
          { $limit: 50 }
        ],
        byStatus: [
          { $group: { _id: '$effectiveStatus', count: { $sum: 1 }, amount: { $sum: { $ifNull: ['$amount', 0] } } } }
        ],
        byType: [
          { $match: { effectiveStatus: { $in: OPEN_STATUSES } } },
          { $group: { _id: '$type', count: { $sum: 1 }, amount: { $sum: { $ifNull: ['$amount', 0] } } } }
        ],
        expiryBuckets: [
          { $match: { effectiveStatus: { $in: OPEN_STATUSES }, validTill: { $type: 'date', $lte: horizon } } },
          {
            $group: {
              _id: {
                $switch: {
                  branches: EXPIRY_BUCKETS.map(b => ({ case: { $lte: [daysLeft, b.max] }, then: b.label })),
                  default: 'later'
                }
              },
              count: { $sum: 1 },
              amount: { $sum: { $ifNull: ['$amount', 0] } }
            }
          }
        ],
        upcoming: [
          { $match: { effectiveStatus: { $in: ['active', 'extended'] }, validTill: { $gte: today, $lte: horizon } } },
          { $sort: { validTill: 1 } },
          { $limit: 10 }
        ],
        expiredUnreleased: [
          { $match: { effectiveStatus: 'expired' } },
          { $sort: { validTill: 1 } },
          { $limit: 10 }
        ]
      }
    }
  ]);

  const summary = (items: any[] = []) =>
    Object.fromEntries(items.map(item => [item._id, { count: item.count, amount: item.amount }]));

  return {
    exposureByBank: (result?.exposureByBank ?? []).map((b: any) => ({
      bank: String(b.bank || '').trim() || 'Bank not recorded',
      amount: b.amount,
      count: b.count
    })),
    byStatus: summary(result?.byStatus),
    byType: summary(result?.byType),
    expiryBuckets: summary(result?.expiryBuckets),
    upcoming: await presentRows(result?.upcoming ?? [], today),
    expiredUnreleased: await presentRows(result?.expiredUnreleased ?? [], today)
  };
};

/** Every held instrument whose validity ends within the alert horizon or has already passed. */
export const alertCandidates = async (today: Date): Promise<RegisterRow[]> => {
  const horizon = new Date(today.getTime() + ALERT_HORIZON_DAYS * DAY_MS);
  return ComplianceInstrument.aggregate([
    ...unifiedRows(today),
    { $match: { effectiveStatus: { $in: OPEN_STATUSES }, validTill: { $type: 'date', $lte: horizon } } },
    { $sort: { validTill: 1 } }
  ]);
};
