import { Request, Response } from 'express';
import SafetyManHours from './SafetyManHours';
import { logger } from '../../../utils/logger';
import { assertProjectAccess, projectFilter, requireProject } from '../../quality/shared/access';
import { badRequest, handle, notFound, num, objectId, pageOf, paged, paramId, queryString, text } from '../../quality/shared/http';

const MANAGE = 'safety.manage';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// ?project ?year
export const listManHours = handle('load man-hours', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = await projectFilter(req.user, MANAGE, queryString(req, 'project'));
  const year = queryString(req, 'year');
  if (year) {
    if (!/^\d{4}$/.test(year)) throw badRequest('year must be YYYY');
    filter.month = { $regex: `^${year}-` };
  }
  const [data, total] = await Promise.all([
    SafetyManHours.find(filter)
      .populate([{ path: 'project', select: 'name' }, { path: 'updatedBy', select: 'name' }])
      .sort({ month: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    SafetyManHours.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

// One entry per project and month: saving again replaces it.
export const saveManHours = handle('save man-hours', async (req: Request, res: Response) => {
  const body = req.body || {};
  const project = objectId(body.project, 'project');
  await requireProject(req.user, project, MANAGE);
  const month = typeof body.month === 'string' && MONTH.test(body.month) ? body.month : null;
  if (!month) throw badRequest('month must be YYYY-MM');
  const entry = await SafetyManHours.findOneAndUpdate(
    { project, month },
    {
      $set: {
        manHours: num(body.manHours, 'manHours', { min: 0, max: 100_000_000, required: true }),
        averageWorkers: num(body.averageWorkers, 'averageWorkers', { min: 0, max: 100_000, integer: true }) ?? null,
        notes: text(body.notes, 'notes', 500) || null,
        updatedBy: req.user._id
      }
    },
    { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
  ).populate([{ path: 'project', select: 'name' }, { path: 'updatedBy', select: 'name' }]);
  logger.info('Man-hours saved', { project, month, userId: String(req.user._id) });
  res.json({ success: true, data: entry });
});

export const deleteManHours = handle('delete man-hours', async (req: Request, res: Response) => {
  const entry = await SafetyManHours.findById(paramId(req));
  if (!entry) throw notFound('Entry not found');
  await assertProjectAccess(req.user, entry.project, MANAGE);
  await entry.deleteOne();
  logger.info('Man-hours deleted', { entryId: String(entry._id), userId: String(req.user._id) });
  res.json({ success: true, message: 'Entry deleted' });
});
