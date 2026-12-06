import { Router } from 'express';
import {
  getEmployeeReport,
  getDepartmentSummary,
  getAttendanceSummary
} from './employeeReportController';
import { authenticateToken } from '../../../middleware/auth.middleware';
import { requirePermission } from '../../../middleware/rbac.middleware';

const router = Router();

// Organisation-wide HR figures: same gate as the employee directory.
router.use(authenticateToken, requirePermission('employees.view'));

router.get('/employee-report', getEmployeeReport);
router.get('/department-summary', getDepartmentSummary);
router.get('/attendance-summary', getAttendanceSummary);

export default router;