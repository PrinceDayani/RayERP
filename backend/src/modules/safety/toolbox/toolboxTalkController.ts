import { Request, Response } from 'express';
import mongoose from 'mongoose';
import ToolboxTalk, { IToolboxAttendee, IToolboxTalk } from './ToolboxTalk';
import User from '../../../models/User';
import Employee from '../../hr/employees/Employee';
import { generateDocumentNumber } from '../../../utils/journalNumberGenerator';
import { hasPermission } from '../../../utils/effectivePermissions';
import { logger } from '../../../utils/logger';
import { assertProjectAccess, projectFilter, requireProject } from '../../quality/shared/access';
import {
  badRequest,
  conflict,
  day,
  dayRange,
  escapeRegex,
  forbidden,
  handle,
  isObjectId,
  list,
  notFound,
  num,
  objectId,
  optionalObjectId,
  pageOf,
  paged,
  paramId,
  queryString,
  requiredText,
  text
} from '../../quality/shared/http';
import { discardUpload, sendStoredFile, storeUpload } from '../../quality/shared/uploads';

const MANAGE = 'safety.manage';
const MAX_PHOTOS = 10;

const POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'conductedBy', select: 'name email' },
  { path: 'createdBy', select: 'name' },
  { path: 'attendees.employee', select: 'employeeId firstName lastName' },
  { path: 'photos.uploadedBy', select: 'name' }
];

/** Attendees by Employee id (name taken from the record) or by name alone. */
const readAttendees = async (raw: unknown): Promise<IToolboxAttendee[]> => {
  const entries = list(raw, 'attendees', 500);
  const ids = entries
    .map((e: any) => e?.employee)
    .filter((id: unknown) => id !== undefined && id !== null && id !== '')
    .map((id: unknown, i: number) => objectId(id, `attendees[${i}].employee`));
  const employees = ids.length ? await Employee.find({ _id: { $in: ids } }).select('firstName lastName').lean() : [];
  const names = new Map(employees.map(e => [String(e._id), `${e.firstName} ${e.lastName || ''}`.trim()]));
  const seen = new Set<string>();
  return entries.map((entry: any, i) => {
    if (!entry || typeof entry !== 'object') throw badRequest(`attendees[${i}] must be an object`);
    const employee = optionalObjectId(entry.employee, `attendees[${i}].employee`);
    if (employee) {
      if (!names.has(employee)) throw badRequest(`attendees[${i}]: employee not found`);
      if (seen.has(employee)) throw badRequest(`attendees[${i}]: employee listed twice`);
      seen.add(employee);
      return { employee: new mongoose.Types.ObjectId(employee), name: names.get(employee)! };
    }
    return { name: requiredText(entry.name, `attendees[${i}].name`, 120) };
  });
};

const readTalk = async (body: any, partial: boolean) => {
  const data: Record<string, unknown> = {};
  if (!partial || body.date !== undefined) {
    const date = day(body.date, 'date', true)!;
    if (date.getTime() > Date.now()) throw badRequest('date cannot be in the future');
    data.date = date;
  }
  if (!partial || body.topic !== undefined) data.topic = requiredText(body.topic, 'topic', 200);
  if (body.location !== undefined) data.location = text(body.location, 'location', 200) || undefined;
  if (body.durationMinutes !== undefined) data.durationMinutes = num(body.durationMinutes, 'durationMinutes', { min: 1, max: 600, integer: true });
  if (body.notes !== undefined) data.notes = text(body.notes, 'notes', 2000) || undefined;
  if (body.conductedBy !== undefined) {
    const conductedBy = objectId(body.conductedBy, 'conductedBy');
    if (!(await User.exists({ _id: conductedBy, status: 'active' }))) throw badRequest('conductedBy must be an active user');
    data.conductedBy = conductedBy;
  }
  if (!partial || body.attendees !== undefined || body.attendeeCount !== undefined) {
    const attendees = body.attendees !== undefined || !partial ? await readAttendees(body.attendees) : undefined;
    const count = num(body.attendeeCount, 'attendeeCount', { min: 1, max: 5000, integer: true }) ?? attendees?.length;
    if (!count) throw badRequest('Give the number of attendees or list them');
    if (attendees && count < attendees.length) throw badRequest('attendeeCount is less than the attendees listed');
    if (attendees) data.attendees = attendees;
    data.attendeeCount = count;
  }
  return data;
};

const loadTalk = async (req: Request) => {
  const talk = await ToolboxTalk.findById(paramId(req));
  if (!talk) throw notFound('Toolbox talk not found');
  await assertProjectAccess(req.user, talk.project, MANAGE);
  return talk;
};

/** The person who recorded or conducted the talk, or a safety manager. */
const assertCanEdit = async (req: Request, talk: IToolboxTalk) => {
  const me = String(req.user._id);
  if (String(talk.createdBy) === me || String(talk.conductedBy) === me) return;
  if (!(await hasPermission(req.user, MANAGE))) throw forbidden('Only the person who recorded this talk or a safety manager can change it');
};

const reply = async (res: Response, talk: IToolboxTalk, status = 200) => {
  await talk.populate(POPULATE);
  res.status(status).json({ success: true, data: talk });
};

// ?project ?from ?to ?q
export const listToolboxTalks = handle('load toolbox talks', async (req: Request, res: Response) => {
  const page = pageOf(req);
  const filter: Record<string, unknown> = {
    ...(await projectFilter(req.user, MANAGE, queryString(req, 'project'))),
    ...dayRange(req, 'date')
  };
  const q = queryString(req, 'q');
  if (q) {
    const pattern = { $regex: escapeRegex(q.slice(0, 100)), $options: 'i' };
    filter.$or = [{ tbtNumber: pattern }, { topic: pattern }, { location: pattern }];
  }
  const [data, total] = await Promise.all([
    ToolboxTalk.find(filter)
      .select('-attendees')
      .populate([{ path: 'project', select: 'name' }, { path: 'conductedBy', select: 'name' }])
      .sort({ date: -1, createdAt: -1 })
      .skip(page.skip)
      .limit(page.limit)
      .lean(),
    ToolboxTalk.countDocuments(filter)
  ]);
  paged(res, data, total, page);
});

export const getToolboxTalk = handle('load the toolbox talk', async (req: Request, res: Response) => {
  await reply(res, await loadTalk(req));
});

export const createToolboxTalk = handle('record the toolbox talk', async (req: Request, res: Response) => {
  const body = req.body || {};
  const projectId = objectId(body.project, 'project');
  await requireProject(req.user, projectId, MANAGE);
  const data = await readTalk(body, false);
  const talk = await ToolboxTalk.create({
    ...data,
    conductedBy: data.conductedBy ?? req.user._id,
    project: projectId,
    tbtNumber: await generateDocumentNumber('TBT'),
    createdBy: req.user._id
  });
  logger.info('Toolbox talk recorded', { talkId: String(talk._id), userId: String(req.user._id) });
  await reply(res, talk, 201);
});

export const updateToolboxTalk = handle('update the toolbox talk', async (req: Request, res: Response) => {
  const talk = await loadTalk(req);
  await assertCanEdit(req, talk);
  talk.set(await readTalk(req.body || {}, true));
  await talk.save();
  await reply(res, talk);
});

export const uploadToolboxTalkPhoto = handle('upload the photo', async (req: Request, res: Response) => {
  const talk = await loadTalk(req);
  await assertCanEdit(req, talk);
  if (talk.photos.length >= MAX_PHOTOS) throw conflict(`A toolbox talk can have at most ${MAX_PHOTOS} photos`);
  const photo = await storeUpload(req, 'safety', 'toolbox-talk', String(talk._id), 'image');
  const updated = await ToolboxTalk.findOneAndUpdate(
    { _id: talk._id, [`photos.${MAX_PHOTOS - 1}`]: { $exists: false } },
    { $push: { photos: photo } },
    { new: true }
  );
  if (!updated) {
    await discardUpload(photo.path);
    throw conflict(`A toolbox talk can have at most ${MAX_PHOTOS} photos`);
  }
  await reply(res, updated, 201);
});

export const getToolboxTalkPhoto = handle('load the photo', async (req: Request, res: Response) => {
  const talk = await ToolboxTalk.findById(paramId(req)).select('project tbtNumber photos').lean();
  if (!talk) throw notFound('Photo not found');
  await assertProjectAccess(req.user, talk.project, MANAGE);
  const index = isObjectId(req.params.photoId) ? talk.photos.findIndex(p => String(p._id) === req.params.photoId) : -1;
  sendStoredFile(res, talk.photos[index], `${talk.tbtNumber}-photo-${index + 1}`);
});
