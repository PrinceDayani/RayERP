import { Request, Response } from 'express';
import mongoose from 'mongoose';
import MaterialTest, { IMaterialTest, ITestRow, TEST_RESULTS } from './MaterialTest';
import MaterialTestType, { TEST_KINDS, TestKind } from './MaterialTestType';
import { NCR_SEVERITIES } from '../ncr/NonConformanceReport';
import { createNcrRecord } from '../ncr/ncrController';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { logger } from '../../../utils/logger';
import { addZonedDays, startOfZonedDay } from '../../../utils/timezoneHelper';
import { assertProjectAccess, projectFilter, requireProject } from '../shared/access';
import {
  badRequest,
  conflict,
  day,
  dayRange,
  escapeRegex,
  handle,
  list,
  notFound,
  num,
  objectId,
  oneOf,
  optionalObjectId,
  optionalOneOf,
  pageOf,
  paged,
  paramId,
  queryString,
  requiredText,
  text
} from '../shared/http';
import { discardUpload, sendStoredFile, storeUpload } from '../shared/uploads';

const MANAGE = 'quality.manage';
const DEFAULT_CUBE_AGES = [7, 28];
const MAX_READINGS = 50;

const POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'testType', select: 'name' },
  { path: 'createdBy', select: 'name email' },
  { path: 'rows.recordedBy', select: 'name' },
  { path: 'report.uploadedBy', select: 'name' },
  { path: 'ncr', select: 'ncrNumber status' }
];

const round = (n: number) => Math.round(n * 1000) / 1000;

const readings = (raw: unknown, field: string): number[] =>
  list(raw, field, MAX_READINGS).map((v, i) => num(v, `${field}[${i}]`, { required: true }) as number);

/** Average of the readings and whether it lies within the row's limits; no limits means no verdict. */
const evaluate = (row: Partial<ITestRow>) => {
  if (!row.observed?.length) return { average: undefined, passed: undefined };
  const average = round(row.observed.reduce((a, b) => a + b, 0) / row.observed.length);
  if (row.specMin === undefined && row.specMax === undefined) return { average, passed: undefined };
  const passed = (row.specMin === undefined || average >= row.specMin) && (row.specMax === undefined || average <= row.specMax);
  return { average, passed };
};

/**
 * Cube tests are decided by the oldest age (the earlier crushes are indicative). Other tests fail
 * as soon as any line fails and pass once every line has passed.
 */
export const overallResult = (kind: TestKind, rows: Partial<ITestRow>[]): (typeof TEST_RESULTS)[number] => {
  if (!rows.length) return 'pending';
  if (kind === 'concrete_cube') {
    const governing = [...rows].sort((a, b) => (a.ageDays ?? 0) - (b.ageDays ?? 0))[rows.length - 1];
    return governing.passed === undefined ? 'pending' : governing.passed ? 'pass' : 'fail';
  }
  if (rows.some(r => r.passed === false)) return 'fail';
  return rows.every(r => r.passed === true) ? 'pass' : 'pending';
};

const limits = (row: any, label: string, fallback: { specMin?: number; specMax?: number }) => {
  const specMin = num(row?.specMin, `${label}.specMin`) ?? fallback.specMin;
  const specMax = num(row?.specMax, `${label}.specMax`) ?? fallback.specMax;
  if (specMin !== undefined && specMax !== undefined && specMin > specMax) throw badRequest(`${label}: minimum exceeds maximum`);
  return { specMin, specMax };
};

const loadTest = async (req: Request) => {
  const test = await MaterialTest.findById(paramId(req));
  if (!test) throw notFound('Test not found');
  await assertProjectAccess(req.user, test.project, MANAGE);
  return test;
};

const reply = async (res: Response, test: IMaterialTest, status = 200) => {
  await test.populate(POPULATE);
  res.status(status).json({ success: true, data: test });
};

// ?project ?kind ?result ?due=today|overdue|upcoming ?from ?to (created) ?q
export const listTests = handle('load material tests', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = {
    ...(await projectFilter(req.user, MANAGE, queryString(req, 'project'))),
    ...dayRange(req, 'createdAt')
  };
  const kind = optionalOneOf(queryString(req, 'kind'), TEST_KINDS, 'kind');
  if (kind) filter.kind = kind;
  const result = optionalOneOf(queryString(req, 'result'), TEST_RESULTS, 'result');
  if (result) filter.result = result;
  const due = optionalOneOf(queryString(req, 'due'), ['today', 'overdue', 'upcoming'] as const, 'due');
  if (due) {
    const today = startOfZonedDay();
    const tomorrow = addZonedDays(today, 1);
    const dueDate = due === 'today' ? { $gte: today, $lt: tomorrow } : due === 'overdue' ? { $lt: today } : { $gte: tomorrow, $lt: addZonedDays(today, 8) };
    filter.rows = { $elemMatch: { dueDate, testedOn: { $exists: false } } };
  }
  const q = queryString(req, 'q');
  if (q) {
    const pattern = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    filter.$or = [{ testNumber: pattern }, { sampleId: pattern }, { title: pattern }, { lab: pattern }];
  }
  const [data, total] = await Promise.all([
    MaterialTest.find(filter)
      .populate([{ path: 'project', select: 'name' }, { path: 'testType', select: 'name' }])
      .sort({ createdAt: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    MaterialTest.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const getTest = handle('load the test', async (req: Request, res: Response) => {
  await reply(res, await loadTest(req));
});

/**
 * Cube tests get one line per age (from the request, the test type, or 7 and 28 days), each due
 * castDate + age; the oldest age carries the specified strength. Other tests take their lines from
 * the request (e.g. one per sieve) or a single "Result" line.
 */
export const createTest = handle('record the test', async (req: Request, res: Response) => {
  const body = req.body || {};
  const projectId = objectId(body.project, 'project');
  await requireProject(req.user, projectId, MANAGE);
  const typeId = optionalObjectId(body.testType, 'testType');
  const testType = typeId ? await MaterialTestType.findById(typeId).lean() : null;
  if (typeId && (!testType || !testType.active)) throw badRequest('Test type not found');
  const kind = testType ? testType.kind : oneOf(body.kind, TEST_KINDS, 'kind');
  if (testType && body.kind !== undefined && body.kind !== testType.kind) throw badRequest('kind does not match the test type');
  const unit = text(body.unit, 'unit', 30) || testType?.unit;
  if (!unit) throw badRequest('unit is required');
  const spec = limits(body, 'specification', { specMin: testType?.specMin, specMax: testType?.specMax });
  const castDate = day(body.castDate, 'castDate');
  const sampledOn = day(body.sampledOn, 'sampledOn');
  const now = new Date();
  const rawRows = list(body.rows, 'rows', 30);

  let rows: Partial<ITestRow>[];
  if (kind === 'concrete_cube') {
    if (!castDate) throw badRequest('castDate is required for cube tests');
    const ages = rawRows.length
      ? rawRows.map((r: any, i) => num(r?.ageDays, `rows[${i}].ageDays`, { min: 1, max: 365, integer: true, required: true }) as number)
      : testType?.ageDays?.length ? testType.ageDays : DEFAULT_CUBE_AGES;
    if (new Set(ages).size !== ages.length) throw badRequest('Each cube age may appear once');
    const sorted = ages.map((age, i) => ({ age, raw: rawRows[i] as any })).sort((a, b) => a.age - b.age);
    rows = sorted.map(({ age, raw }, i) => {
      const last = i === sorted.length - 1;
      return {
        label: `${age} days`,
        ageDays: age,
        dueDate: addZonedDays(castDate, age),
        ...limits(raw, `rows[${i}]`, last ? spec : {})
      };
    });
  } else {
    rows = rawRows.length
      ? rawRows.map((r: any, i) => ({ label: requiredText(r?.label, `rows[${i}].label`, 60), ...limits(r, `rows[${i}]`, spec) }))
      : [{ label: 'Result', ...spec }];
    if (rows.some(r => r.specMin === undefined && r.specMax === undefined)) throw badRequest('Give the specified minimum or maximum for every line');
  }
  const governing = rows[rows.length - 1];
  if (governing.specMin === undefined && governing.specMax === undefined) throw badRequest('Give the specified minimum or maximum');

  // Readings sent with the test are recorded straight away (e.g. a slump taken on site).
  rawRows.forEach((raw: any, i) => {
    if (raw?.observed === undefined || kind === 'concrete_cube') return;
    const row = rows[i];
    row.observed = readings(raw.observed, `rows[${i}].observed`);
    if (!row.observed.length) return;
    row.testedOn = day(raw.testedOn, `rows[${i}].testedOn`) ?? startOfZonedDay(now);
    row.recordedBy = req.user._id as mongoose.Types.ObjectId;
    row.recordedAt = now;
    Object.assign(row, evaluate(row));
  });

  const test = await MaterialTest.create({
    testNumber: await generateDocumentNumber('MT'),
    project: projectId,
    kind,
    testType: testType?._id,
    title: requiredText(body.title, 'title', 200),
    sampleId: requiredText(body.sampleId, 'sampleId', 60),
    location: text(body.location, 'location', 200) || undefined,
    unit,
    castDate,
    sampledOn,
    lab: text(body.lab, 'lab', 120) || undefined,
    rows,
    result: overallResult(kind, rows),
    remarks: text(body.remarks, 'remarks', 1000) || undefined,
    createdBy: req.user._id
  });
  logger.info('Material test recorded', { testId: String(test._id), userId: String(req.user._id) });
  await reply(res, test, 201);
});

// Readings for one line (a cube age, a sieve). Corrections are allowed until an NCR is raised.
export const recordTestRow = handle('record the readings', async (req: Request, res: Response) => {
  const test = await loadTest(req);
  if (test.ncr) throw conflict('An NCR has been raised on this test; record a new test instead');
  const row = test.rows.find(r => String(r._id) === req.params.rowId);
  if (!row) throw notFound('Test line not found');
  const observed = readings(req.body?.observed, 'observed');
  if (!observed.length) throw badRequest('Enter at least one reading');
  const testedOn = day(req.body?.testedOn, 'testedOn') ?? startOfZonedDay();
  if (testedOn.getTime() > Date.now()) throw badRequest('testedOn cannot be in the future');
  if (test.castDate && testedOn < test.castDate) throw badRequest('testedOn cannot be before the cast date');
  row.observed = observed;
  row.testedOn = testedOn;
  row.recordedBy = req.user._id as mongoose.Types.ObjectId;
  row.recordedAt = new Date();
  const { average, passed } = evaluate(row);
  row.average = average;
  row.passed = passed;
  test.result = overallResult(test.kind, test.rows);
  if (req.body?.lab !== undefined) test.lab = text(req.body.lab, 'lab', 120) || undefined;
  await test.save();
  await reply(res, test);
});

// Lab report (PDF or image); a new upload replaces the previous one.
export const uploadTestReport = handle('upload the report', async (req: Request, res: Response) => {
  const test = await loadTest(req);
  const report = await storeUpload(req, 'quality', 'test-report', String(test._id), 'image-or-pdf');
  const previous = test.report?.path;
  const updated = await MaterialTest.findByIdAndUpdate(test._id, { $set: { report } }, { new: true });
  if (!updated) {
    await discardUpload(report.path);
    throw notFound('Test not found');
  }
  if (previous) await discardUpload(previous);
  await reply(res, updated, 201);
});

export const getTestReport = handle('load the report', async (req: Request, res: Response) => {
  const test = await MaterialTest.findById(paramId(req)).select('project testNumber report').lean();
  if (!test) throw notFound('Report not found');
  await assertProjectAccess(req.user, test.project, MANAGE);
  sendStoredFile(res, test.report, `${test.testNumber}-report`);
});

export const raiseNcrFromTest = handle('raise the NCR', async (req: Request, res: Response) => {
  const test = await loadTest(req);
  if (test.result !== 'fail') throw conflict('Only a failed test raises an NCR');
  if (test.ncr) throw conflict('An NCR is already raised for this test');
  const failed = test.rows.filter(r => r.passed === false);
  const severity = optionalOneOf(req.body?.severity, NCR_SEVERITIES, 'severity') ?? 'major';
  const ncr = await createNcrRecord(
    {
      project: test.project,
      source: 'test',
      sourceId: test._id as mongoose.Types.ObjectId,
      title: `Failed test ${test.testNumber}: ${test.title}`.slice(0, 200),
      description: [
        `Sample ${test.sampleId}${test.lab ? `, lab ${test.lab}` : ''}.`,
        ...failed.map(r => {
          const limit = [r.specMin !== undefined ? `min ${r.specMin}` : '', r.specMax !== undefined ? `max ${r.specMax}` : ''].filter(Boolean).join(', ');
          return `${r.label}: average ${r.average} ${test.unit} against ${limit} ${test.unit}`;
        })
      ].join('\n').slice(0, 4000),
      location: test.location,
      severity
    },
    req.user._id as mongoose.Types.ObjectId
  );
  const linked = await MaterialTest.findOneAndUpdate({ _id: test._id, ncr: { $exists: false } }, { $set: { ncr: ncr._id } }, { new: true });
  if (!linked) {
    await ncr.deleteOne();
    throw conflict('An NCR is already raised for this test');
  }
  res.status(201).json({ success: true, data: { _id: ncr._id, ncrNumber: ncr.ncrNumber } });
});

// Test types: the company's catalogue of tests with their default specifications.

const readTestType = (body: any, partial: boolean) => {
  const data: Record<string, unknown> = {};
  if (!partial || body.name !== undefined) data.name = requiredText(body.name, 'name', 120);
  if (!partial || body.kind !== undefined) data.kind = oneOf(body.kind, TEST_KINDS, 'kind');
  if (!partial || body.unit !== undefined) data.unit = requiredText(body.unit, 'unit', 30);
  if (!partial || body.specMin !== undefined) data.specMin = num(body.specMin, 'specMin');
  if (!partial || body.specMax !== undefined) data.specMax = num(body.specMax, 'specMax');
  if (body.ageDays !== undefined) {
    const ages = list(body.ageDays, 'ageDays', 6).map((a, i) => num(a, `ageDays[${i}]`, { min: 1, max: 365, integer: true, required: true }) as number);
    if (new Set(ages).size !== ages.length) throw badRequest('Each age may appear once');
    data.ageDays = ages.sort((a, b) => a - b);
  }
  if (body.standard !== undefined) data.standard = text(body.standard, 'standard', 120) || undefined;
  if (body.active !== undefined) {
    if (typeof body.active !== 'boolean') throw badRequest('active must be true or false');
    data.active = body.active;
  }
  if (data.specMin !== undefined && data.specMax !== undefined && (data.specMin as number) > (data.specMax as number)) {
    throw badRequest('specMin exceeds specMax');
  }
  return data;
};

export const listTestTypes = handle('load test types', async (req: Request, res: Response) => {
  const filter: Record<string, unknown> = {};
  if (queryString(req, 'active') !== 'all') filter.active = true;
  const types = await MaterialTestType.find(filter).sort({ kind: 1, name: 1 }).limit(500).lean();
  res.json({ success: true, data: types });
});

export const createTestType = handle('create the test type', async (req: Request, res: Response) => {
  try {
    const type = await MaterialTestType.create({ ...readTestType(req.body || {}, false), createdBy: req.user._id, updatedBy: req.user._id });
    res.status(201).json({ success: true, data: type });
  } catch (error: any) {
    if (error?.code === 11000) throw conflict('A test type with this name already exists');
    throw error;
  }
});

export const updateTestType = handle('update the test type', async (req: Request, res: Response) => {
  const type = await MaterialTestType.findById(paramId(req));
  if (!type) throw notFound('Test type not found');
  type.set(readTestType(req.body || {}, true));
  if (type.specMin != null && type.specMax != null && type.specMin > type.specMax) throw badRequest('specMin exceeds specMax');
  type.updatedBy = req.user._id as mongoose.Types.ObjectId;
  try {
    await type.save();
  } catch (error: any) {
    if (error?.code === 11000) throw conflict('A test type with this name already exists');
    throw error;
  }
  res.json({ success: true, data: type });
});
