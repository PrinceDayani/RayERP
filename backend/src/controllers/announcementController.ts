import { Request, Response } from 'express';
import Announcement, { ANNOUNCEMENT_AUDIENCES } from '../models/Announcement';
import Employee from '../modules/hr/employees/Employee';
import { Viewer, isManagement, loadViewer, notifyUsers } from '../services/hierarchyService';
import { logger } from '../utils/logger';

const PAGE_SIZE = 30;
const OBJECT_ID = /^[a-f\d]{24}$/i;
const POPULATE = [
  { path: 'createdBy', select: 'name' },
  { path: 'teamLeader', select: 'name' }
];

const pageOf = (req: Request) => Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);

// A team leader (not management) may announce to the people reporting to them, the same people a
// team announcement for them reaches.
const leadsOwnTeam = (viewer: Viewer): boolean => !isManagement(viewer) && viewer.employee?.tier === 'team_leader';

// The author or Root / level 80+ may remove an announcement.
const canDelete = (viewer: Viewer, createdBy: unknown): boolean =>
  viewer.fullAccess || String((createdBy as { _id?: unknown } | null)?._id ?? createdBy) === viewer.userId;

// Everyone sees `all` announcements; a team announcement reaches its leader and the people
// reporting to that leader. Management sees every announcement.
export const getAnnouncements = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    let filter: Record<string, unknown> = {};
    if (!isManagement(viewer)) {
      const leaders = [viewer.userId];
      if (viewer.employee?.manager) {
        const manager = await Employee.findById(viewer.employee.manager).select('user').lean();
        if (manager) leaders.push(String(manager.user));
      }
      filter = { $or: [{ audience: 'all' }, { audience: 'team', teamLeader: { $in: leaders } }] };
    }
    const page = pageOf(req);
    const [announcements, total] = await Promise.all([
      Announcement.find(filter).populate(POPULATE).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      Announcement.countDocuments(filter)
    ]);
    res.json({
      success: true,
      data: announcements.map(a => ({ ...a, canDelete: canDelete(viewer, a.createdBy) })),
      pagination: { page, limit: PAGE_SIZE, total },
      // canAnnounce: everyone or any team (management). canAnnounceToTeam: the caller's own team only.
      canAnnounce: isManagement(viewer),
      canAnnounceToTeam: leadsOwnTeam(viewer)
    });
  } catch (error) {
    logger.error('Error fetching announcements', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching announcements' });
  }
};

// Team leaders a team announcement can target, with team sizes. Management only.
export const getAnnouncementTeams = async (req: Request, res: Response) => {
  try {
    if (!isManagement(await loadViewer(String(req.user._id)))) {
      return res.status(403).json({ success: false, message: 'Only management can make announcements' });
    }
    const leaders = await Employee.find({ tier: 'team_leader' })
      .select('user firstName lastName employeeId')
      .sort({ firstName: 1, lastName: 1 })
      .lean();
    const sizes = await Employee.aggregate([
      { $match: { manager: { $in: leaders.map(l => l._id) } } },
      { $group: { _id: '$manager', members: { $sum: 1 } } }
    ]);
    const memberCount = new Map(sizes.map(s => [String(s._id), s.members as number]));
    res.json({
      success: true,
      data: leaders.map(l => ({
        userId: String(l.user),
        name: `${l.firstName} ${l.lastName}`.trim(),
        code: l.employeeId,
        members: memberCount.get(String(l._id)) ?? 0
      }))
    });
  } catch (error) {
    logger.error('Error fetching announcement teams', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching teams' });
  }
};

export const createAnnouncement = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    const { title, body, audience, teamLeader } = req.body;
    if (!isManagement(viewer)) {
      const ownTeam = leadsOwnTeam(viewer) && audience === 'team' && teamLeader === viewer.userId;
      if (!ownTeam) {
        return res.status(403).json({
          success: false,
          message: leadsOwnTeam(viewer)
            ? 'Team leaders can announce to their own team only'
            : 'Only management and team leaders can make announcements'
        });
      }
    }
    if (typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 120) {
      return res.status(400).json({ success: false, message: 'title must be 3-120 characters' });
    }
    if (typeof body !== 'string' || !body.trim() || body.trim().length > 2000) {
      return res.status(400).json({ success: false, message: 'body must be 1-2000 characters' });
    }
    if (!ANNOUNCEMENT_AUDIENCES.includes(audience)) {
      return res.status(400).json({ success: false, message: "audience must be 'all' or 'team'" });
    }

    let recipients: string[];
    if (audience === 'team') {
      const leader = typeof teamLeader === 'string' && OBJECT_ID.test(teamLeader)
        ? await Employee.findOne({ user: teamLeader, tier: 'team_leader' }).select('_id user').lean()
        : null;
      if (!leader) {
        return res.status(400).json({ success: false, message: 'teamLeader must be the user id of a team leader' });
      }
      const members = await Employee.find({ manager: leader._id }).select('user').lean();
      recipients = [String(leader.user), ...members.map(m => String(m.user))];
    } else {
      const everyone = await Employee.find({ status: 'active' }).select('user').lean();
      recipients = everyone.map(e => String(e.user));
    }

    const announcement = await Announcement.create({
      title: title.trim(),
      body: body.trim(),
      audience,
      teamLeader: audience === 'team' ? teamLeader : undefined,
      createdBy: req.user._id
    });
    await announcement.populate(POPULATE);

    await notifyUsers(recipients.filter(id => id !== viewer.userId), {
      type: 'info',
      title: `Announcement: ${announcement.title}`,
      message: announcement.body.slice(0, 200),
      metadata: { kind: 'announcement', id: String(announcement._id) }
    });

    res.status(201).json({ success: true, data: announcement });
  } catch (error) {
    logger.error('Error creating announcement', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error creating announcement' });
  }
};

export const deleteAnnouncement = async (req: Request, res: Response) => {
  try {
    const viewer = await loadViewer(String(req.user._id));
    const announcement = OBJECT_ID.test(req.params.id) ? await Announcement.findById(req.params.id) : null;
    if (!announcement) {
      return res.status(404).json({ success: false, message: 'Announcement not found' });
    }
    if (!canDelete(viewer, announcement.createdBy)) {
      return res.status(403).json({ success: false, message: 'Only the author can remove this announcement' });
    }
    await announcement.deleteOne();
    res.json({ success: true, message: 'Announcement removed' });
  } catch (error) {
    logger.error('Error deleting announcement', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error deleting announcement' });
  }
};
