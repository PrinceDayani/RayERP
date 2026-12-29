import { Request, Router } from 'express';
import rateLimit from 'express-rate-limit';
import {
  getAllAttendance,
  getMyAttendance,
  getPendingAttendance,
  getTeamToday,
  getAttendanceById,
  checkIn,
  checkOut,
  receiveAttendancePhoto,
  uploadAttendancePhoto,
  uploadSitePhoto,
  getSitePhoto,
  getAttendancePhoto,
  getPhotoGallery,
  checkPhoto,
  getAttendanceStats,
  getTodayStats,
  requestAttendance,
  approveAttendance,
  markForTeamMember,
  syncCardData,
  updateAttendance,
  deleteAttendance
} from './attendanceController';
import { protect } from '../../../middleware/auth.middleware';
import { requirePermission } from '../../../middleware/rbac.middleware';
import { requireAttendancePermission, requireManagerPermission } from './attendancePermission.middleware';

const router = Router();

// Keyed by account rather than IP: a whole site's phones can share one carrier IP.
const photoUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  keyGenerator: (req: Request) => String(req.user?._id ?? req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many photo uploads. Please try again later.' }
});

router.use(protect);

// View permissions - all employees can view attendance
router.get('/', requirePermission('attendance.view'), getAllAttendance);
router.get('/stats', requirePermission('attendance.view'), getAttendanceStats);
router.get('/today-stats', requirePermission('attendance.view'), getTodayStats);
// Caller's own records (with captured locations) for a startDate..endDate range
router.get('/me', getMyAttendance);
// Pending approval queue (with captured locations) for managers
router.get('/pending', requireManagerPermission('attendance.edit'), getPendingAttendance);
// Today's check-ins (with locations) and active employees not yet marked, for supervisors
router.get('/team-today', requireManagerPermission('attendance.edit'), getTeamToday);
// Photos of the last 7 days: the caller's own, plus their team's for approvers (?page=, ?employee=, ?mine=true)
router.get('/photos', getPhotoGallery);
// Whose photo this is and whether it was altered, from its hidden hash (multipart field 'photo')
router.post('/photos/check', requireManagerPermission('attendance.edit'), photoUploadLimiter, receiveAttendancePhoto, checkPhoto);
// Check-in / check-out photo (kind = checkin | checkout), own or in the approver's scope; ?size=thumb for a small copy
router.get('/:id/photo/:kind', getAttendancePhoto);
// Extra site photo, own or in the approver's scope; ?size=thumb for a small copy
router.get('/:id/site-photos/:photoId', getSitePhoto);
router.get('/:id', requirePermission('attendance.view'), getAttendanceById);

// Mark/Request attendance - employees can request attendance (needs approval)
router.post('/mark', requireAttendancePermission('attendance.mark', true), requestAttendance);
router.post('/request', requireAttendancePermission('attendance.mark', true), requestAttendance);
router.post('/checkin', requireAttendancePermission('attendance.mark', true), checkIn);
router.post('/checkout', requireAttendancePermission('attendance.mark', true), checkOut);
// Stamped photo (multipart field 'photo', JPEG/PNG/WebP up to 5 MB) for the caller's own check-in or
// check-out, matched by the Idempotency-Key header that mark was sent with
router.post('/photo', requireAttendancePermission('attendance.mark', true), photoUploadLimiter, receiveAttendancePhoto, uploadAttendancePhoto);
// More site photos for the caller's own check-in/out (Idempotency-Key = the mark, X-Photo-Id = the photo)
router.post('/site-photos', requireAttendancePermission('attendance.mark', true), photoUploadLimiter, receiveAttendancePhoto, uploadSitePhoto);

// Approve attendance requests - only managers
router.put('/:id/approve', requireManagerPermission('attendance.edit'), approveAttendance);
// Reviewers mark a day for someone in their team (body: employee, date, checkIn, checkOut?, status?,
// reason); it waits for approval by another reviewer
router.post('/team-mark', requireManagerPermission('attendance.edit'), markForTeamMember);

// Card reader integration: creates auto-approved records, so only accounts granted attendance.card_sync
router.post('/card-sync', requirePermission('attendance.card_sync'), syncCardData);

// Correct a team member's day (body: status?, checkIn?, checkOut?, reason); administrators edit directly,
// other reviewers' corrections go back to approval
router.put('/:id', requireManagerPermission('attendance.edit'), updateAttendance);
router.delete('/:id', requireManagerPermission('attendance.edit'), deleteAttendance);

export default router;