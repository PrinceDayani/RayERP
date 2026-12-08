import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validateCsrfToken } from '../../middleware/csrf.middleware';
import { reportRateLimiter } from '../../middleware/reportRateLimit';
import { listBoqItems, listProjectOptions, listProjectPeople } from './shared/lookupController';
import { receiveFile, uploadLimiter } from './shared/uploads';
import { createItp, getItp, listItps, updateItp } from './itp/itpController';
import {
  cancelInspection,
  createInspection,
  getInspection,
  getInspectionPhoto,
  listInspections,
  raiseNcrFromInspection,
  recordInspectionResult,
  signOffInspection,
  uploadInspectionPhoto
} from './inspections/inspectionController';
import {
  createTest,
  createTestType,
  getTest,
  getTestReport,
  listTests,
  listTestTypes,
  raiseNcrFromTest,
  recordTestRow,
  updateTestType,
  uploadTestReport
} from './tests/materialTestController';
import {
  closeNcr,
  createNcr,
  getNcr,
  getNcrPhoto,
  listNcrs,
  setNcrStatus,
  updateNcr,
  updateNcrAction,
  uploadNcrPhoto
} from './ncr/ncrController';
import { qualitySummary } from './reports/qualityReportController';

// Mounted at /api/quality.
const router = Router();

const view = requirePermission('quality.view');
const manage = requirePermission('quality.manage');
const inspect = requirePermission('quality.inspect');
const approve = requirePermission('quality.approve');

router.use(protect);

// Pickers: projects in the caller's scope, a project's people, and its latest BOQ lines (read-only)
router.get('/lookups/projects', view, listProjectOptions('quality.manage'));
router.get('/lookups/projects/:projectId/people', view, listProjectPeople('quality.manage'));
router.get('/lookups/projects/:projectId/boq-items', view, listBoqItems('quality.manage'));

// Test type catalogue (?active=all includes inactive types)
router.get('/test-types', view, listTestTypes);
router.post('/test-types', manage, validateCsrfToken, createTestType);
router.put('/test-types/:id', manage, validateCsrfToken, updateTestType);

// Inspection & Test Plans per project, with checkpoints
router.get('/itps', view, listItps);
router.get('/itps/:id', view, getItp);
router.post('/itps', manage, validateCsrfToken, createItp);
router.put('/itps/:id', manage, validateCsrfToken, updateItp);

// Inspection requests (RFI) against ITP checkpoints
router.get('/inspections', view, listInspections);
router.get('/inspections/:id', view, getInspection);
router.post('/inspections', inspect, validateCsrfToken, createInspection);
// Inspector records approved / approved_with_comments / rejected with comments
router.post('/inspections/:id/result', inspect, validateCsrfToken, recordInspectionResult);
// Quality approval of a recorded inspection
router.post('/inspections/:id/sign-off', approve, validateCsrfToken, signOffInspection);
router.post('/inspections/:id/cancel', inspect, validateCsrfToken, cancelInspection);
// Photo (multipart field 'file', JPEG/PNG/WebP up to 10 MB)
router.post('/inspections/:id/photos', inspect, uploadLimiter, validateCsrfToken, receiveFile, uploadInspectionPhoto);
router.get('/inspections/:id/photos/:photoId', view, getInspectionPhoto);
// Raise an NCR from a rejected inspection
router.post('/inspections/:id/ncr', inspect, validateCsrfToken, raiseNcrFromInspection);

// Material tests (?due=today|overdue|upcoming for cube ages awaiting crushing)
router.get('/tests', view, listTests);
router.get('/tests/:id', view, getTest);
router.post('/tests', inspect, validateCsrfToken, createTest);
// Readings for one line of a test (a cube age, a sieve)
router.put('/tests/:id/rows/:rowId', inspect, validateCsrfToken, recordTestRow);
// Lab report (multipart field 'file', PDF or image up to 10 MB)
router.post('/tests/:id/report', inspect, uploadLimiter, validateCsrfToken, receiveFile, uploadTestReport);
router.get('/tests/:id/report', view, getTestReport);
// Raise an NCR from a failed test
router.post('/tests/:id/ncr', inspect, validateCsrfToken, raiseNcrFromTest);

// Non-conformance reports
router.get('/ncrs', view, listNcrs);
router.get('/ncrs/:id', view, getNcr);
router.post('/ncrs', inspect, validateCsrfToken, createNcr);
router.put('/ncrs/:id', inspect, validateCsrfToken, updateNcr);
// Action owner (or a quality inspector) marks an action done or open
router.put('/ncrs/:id/actions/:actionId', view, validateCsrfToken, updateNcrAction);
// open / action_taken / verified
router.post('/ncrs/:id/status', inspect, validateCsrfToken, setNcrStatus);
// Close a verified NCR (not by its raiser unless admin)
router.post('/ncrs/:id/close', approve, validateCsrfToken, closeNcr);
router.post('/ncrs/:id/photos', inspect, uploadLimiter, validateCsrfToken, receiveFile, uploadNcrPhoto);
router.get('/ncrs/:id/photos/:photoId', view, getNcrPhoto);

// Inspection pass rate, open NCRs by age, test failure rate (?project ?from ?to)
router.get('/reports/summary', view, reportRateLimiter, qualitySummary);

export default router;
