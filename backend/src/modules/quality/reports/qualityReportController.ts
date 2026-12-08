import { Request, Response } from 'express';
import InspectionRequest from '../inspections/InspectionRequest';
import MaterialTest from '../tests/MaterialTest';
import NonConformanceReport from '../ncr/NonConformanceReport';
import Project from '../../../models/Project';
import { projectFilter } from '../shared/access';
import { dayRange, handle, queryString } from '../shared/http';

const MANAGE = 'quality.manage';
const DAY_MS = 24 * 60 * 60 * 1000;

const AGE_BUCKETS = [
  { label: '0-7 days', maxDays: 7 },
  { label: '8-30 days', maxDays: 30 },
  { label: '31-90 days', maxDays: 90 },
  { label: 'Over 90 days', maxDays: Infinity }
];

const rate = (part: number, total: number) => (total ? Math.round((part / total) * 1000) / 10 : null);

const projectNames = async (ids: unknown[]) => {
  const projects = await Project.find({ _id: { $in: ids } }).select('name').lean();
  return new Map(projects.map(p => [String(p._id), p.name]));
};

/**
 * Inspection pass rate per project, open NCRs by age, and test failure rate by test kind, for the
 * projects in the caller's scope. ?project narrows to one; ?from / ?to bound inspections by the
 * day they were inspected and tests by the day they were recorded.
 */
export const qualitySummary = handle('build the quality report', async (req: Request, res: Response) => {
  const scope = await projectFilter(req.user, MANAGE, queryString(req, 'project'));

  const [inspections, tests, testsByProject, openNcrs] = await Promise.all([
    InspectionRequest.aggregate([
      { $match: { ...scope, ...dayRange(req, 'inspectedAt'), result: { $exists: true } } },
      {
        $group: {
          _id: '$project',
          total: { $sum: 1 },
          approved: { $sum: { $cond: [{ $eq: ['$result', 'approved'] }, 1, 0] } },
          approvedWithComments: { $sum: { $cond: [{ $eq: ['$result', 'approved_with_comments'] }, 1, 0] } },
          rejected: { $sum: { $cond: [{ $eq: ['$result', 'rejected'] }, 1, 0] } }
        }
      }
    ]),
    MaterialTest.aggregate([
      { $match: { ...scope, ...dayRange(req, 'createdAt'), result: { $in: ['pass', 'fail'] } } },
      { $group: { _id: '$kind', total: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ['$result', 'fail'] }, 1, 0] } } } },
      { $sort: { _id: 1 } }
    ]),
    MaterialTest.aggregate([
      { $match: { ...scope, ...dayRange(req, 'createdAt'), result: { $in: ['pass', 'fail'] } } },
      { $group: { _id: '$project', total: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ['$result', 'fail'] }, 1, 0] } } } }
    ]),
    NonConformanceReport.find({ ...scope, status: { $ne: 'closed' } }).select('project severity status createdAt').lean()
  ]);

  const names = await projectNames([
    ...inspections.map(i => i._id),
    ...testsByProject.map(t => t._id),
    ...openNcrs.map(n => n.project)
  ]);

  const now = Date.now();
  const buckets = AGE_BUCKETS.map(b => ({ label: b.label, total: 0, minor: 0, major: 0, critical: 0 }));
  const ncrByProject = new Map<string, { project: string; name: string; open: number; oldestDays: number }>();
  for (const ncr of openNcrs) {
    const ageDays = Math.floor((now - new Date(ncr.createdAt).getTime()) / DAY_MS);
    const bucket = buckets[AGE_BUCKETS.findIndex(b => ageDays <= b.maxDays)];
    bucket.total += 1;
    bucket[ncr.severity] += 1;
    const key = String(ncr.project);
    const row = ncrByProject.get(key) ?? { project: key, name: names.get(key) ?? 'Unknown project', open: 0, oldestDays: 0 };
    row.open += 1;
    row.oldestDays = Math.max(row.oldestDays, ageDays);
    ncrByProject.set(key, row);
  }

  const totalInspected = inspections.reduce((a, i) => a + i.total, 0);
  const totalPassed = inspections.reduce((a, i) => a + i.approved + i.approvedWithComments, 0);
  const totalTests = tests.reduce((a, t) => a + t.total, 0);
  const totalFailed = tests.reduce((a, t) => a + t.failed, 0);

  res.json({
    success: true,
    data: {
      inspectionPassRate: {
        overall: { total: totalInspected, passed: totalPassed, rate: rate(totalPassed, totalInspected) },
        byProject: inspections
          .map(i => ({
            project: String(i._id),
            name: names.get(String(i._id)) ?? 'Unknown project',
            total: i.total,
            approved: i.approved,
            approvedWithComments: i.approvedWithComments,
            rejected: i.rejected,
            rate: rate(i.approved + i.approvedWithComments, i.total)
          }))
          .sort((a, b) => a.name.localeCompare(b.name))
      },
      openNcrsByAge: {
        total: openNcrs.length,
        buckets,
        byProject: [...ncrByProject.values()].sort((a, b) => b.open - a.open)
      },
      testFailureRate: {
        overall: { total: totalTests, failed: totalFailed, rate: rate(totalFailed, totalTests) },
        byKind: tests.map(t => ({ kind: t._id, total: t.total, failed: t.failed, rate: rate(t.failed, t.total) })),
        byProject: testsByProject
          .map(t => ({ project: String(t._id), name: names.get(String(t._id)) ?? 'Unknown project', total: t.total, failed: t.failed, rate: rate(t.failed, t.total) }))
          .sort((a, b) => a.name.localeCompare(b.name))
      }
    }
  });
});
