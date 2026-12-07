import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { reportRateLimiter } from '../../middleware/reportRateLimit';
import {
  decideTeamWeek,
  getMyProjects,
  getMyWeek,
  getMyWeeks,
  getProjectReport,
  getTeamWeek,
  getTeamWeeks,
  putMyDay,
  recallMyWeek,
  submitMyWeek
} from './timesheetController';

// Reviewer and report access mixes reporting lines, project roles and permissions
// (timesheets.approve, timesheets.view_all), so it is checked in the controller.
const router = Router();

router.use(protect);

// Caller's week (any date in it): entries per day, attended hours, status and whether it can be edited
router.get('/me/week', getMyWeek);
// Replace the caller's entries for one day (an empty list clears it); creates the week if needed
router.put('/me/days/:date', putMyDay);
// Submit the caller's week for review (optional Idempotency-Key header makes retries safe)
router.post('/me/weeks/:weekStart/submit', submitMyWeek);
// Take a submitted week back to draft
router.post('/me/weeks/:weekStart/recall', recallMyWeek);
// Projects the caller may log against, with their open tasks; q searches by name or job number
router.get('/me/projects', getMyProjects);
// Caller's weeks, newest first
router.get('/me/weeks', getMyWeeks);

// Weeks in the reviewer's scope, by status (default submitted) and optional week
router.get('/team/weeks', getTeamWeeks);
// One week in the reviewer's scope with its days
router.get('/team/weeks/:id', getTeamWeek);
// Approve or reject a submitted week (a rejection needs a reason)
router.post('/team/weeks/:id/decide', decideTeamWeek);

// Approved hours per project and person over a date range
router.get('/reports/projects', reportRateLimiter, getProjectReport);

export default router;
