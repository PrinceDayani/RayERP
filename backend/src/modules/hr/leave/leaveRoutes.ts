import { Router } from 'express';
import {
  getAllLeaves,
  createLeave,
  updateLeaveStatus,
  cancelLeave,
  getLeaveBalance,
  getMyLeaveBalance,
  getMyLeaves,
  getPendingLeaves,
  previewMyLeave
} from './leaveController';
import { protect } from '../../../middleware/auth.middleware';
import { requirePermission } from '../../../middleware/rbac.middleware';
import { requireLeavePermission, requireLeaveManagerPermission } from './leavePermission.middleware';

const router = Router();

router.use(protect);

// View permissions - all employees can view leaves
router.get('/', requirePermission('leaves.view'), getAllLeaves);
// Caller's own leaves, newest first (?page, ?limit up to 100; default 50) and their employee id for applying
router.get('/me', getMyLeaves);
// Caller's own balance per leave type: used, pending and total for this year
router.get('/me/balance', getMyLeaveBalance);
// Days a leave would be charged for ?start&end (YYYY-MM-DD), optional ?halfDay=first|second and ?type
router.get('/me/preview', previewMyLeave);
// Pending requests from the reviewer's team (hierarchy-scoped, excludes their own)
router.get('/pending', requireLeaveManagerPermission('leaves.approve'), getPendingLeaves);
// One employee's balance: themselves, their reviewers, or HR (leaves.view with employees.view)
router.get('/balance/:employeeId', getLeaveBalance);

// Apply for leave - employees can apply for their own leave only
router.post('/', requireLeavePermission('leaves.apply', true), createLeave);

// Approve leave - only managers can approve leaves
router.put('/:id/status', requireLeaveManagerPermission('leaves.approve'), updateLeaveStatus);

// Cancel leave: one's own while pending or not yet started, or a reviewer's team member's
router.put('/:id/cancel', cancelLeave);

export default router;
