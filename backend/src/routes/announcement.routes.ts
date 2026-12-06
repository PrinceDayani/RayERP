import { Router } from 'express';
import {
  createAnnouncement,
  deleteAnnouncement,
  getAnnouncementTeams,
  getAnnouncements
} from '../controllers/announcementController';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.use(protect);

// Announcements visible to the caller (all + their team's), newest first
router.get('/', getAnnouncements);
// Management: team leaders available as a team audience
router.get('/teams', getAnnouncementTeams);
// Management: announce to everyone or to one team
router.post('/', createAnnouncement);
// Author or Root: remove an announcement
router.delete('/:id', deleteAnnouncement);

export default router;
