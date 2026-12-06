import { Router } from 'express';
import { getManagementDashboard, getMyRole, getTeamSiteReports, getTeamTimesheet } from '../controllers/teamReportsController';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.use(protect);

// Caller's tier, reports-to, and whether they review others / are management
router.get('/me', getMyRole);
// Team leaders / management: people x days attendance for ?month&year
router.get('/timesheet', getTeamTimesheet);
// Management: today, month and pending-work overview
router.get('/dashboard', getManagementDashboard);
// Team leaders / management: daily site reports from their team, optional ?project
router.get('/site-reports', getTeamSiteReports);

export default router;
