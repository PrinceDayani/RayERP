import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { requirePermission } from '../../middleware/rbac.middleware';
import { validateCsrfToken } from '../../middleware/csrf.middleware';
import { reportRateLimiter } from '../../middleware/reportRateLimit';
import { reportIncident } from '../../controllers/incidentController';
import { listEmployeeOptions, listProjectOptions, listProjectPeople } from '../quality/shared/lookupController';
import { receiveFile, uploadLimiter } from '../quality/shared/uploads';
import {
  classifyIncident,
  getIncident,
  getIncidentPhotoForSafety,
  listIncidents,
  saveInvestigation,
  setIncidentStatus,
  updateInvestigationAction,
  uploadIncidentPhotoBySafety
} from './incidents/incidentManagementController';
import {
  activatePermit,
  approvePermit,
  cancelPermit,
  checkPrecautions,
  closePermit,
  getPermit,
  listPermits,
  requestPermit,
  updatePermit
} from './permits/permitController';
import {
  createToolboxTalk,
  getToolboxTalk,
  getToolboxTalkPhoto,
  listToolboxTalks,
  updateToolboxTalk,
  uploadToolboxTalkPhoto
} from './toolbox/toolboxTalkController';
import {
  completeAudit,
  createAudit,
  getAudit,
  getAuditPhoto,
  listAudits,
  raiseAuditAction,
  updateAudit,
  updateAuditAction,
  uploadAuditPhoto
} from './audits/safetyAuditController';
import { createPpeIssue, listPpeIssues, updatePpeIssue } from './ppe/ppeController';
import { deleteManHours, listManHours, saveManHours } from './manHours/manHoursController';
import { safetySummary } from './reports/safetyReportController';

// Mounted at /api/safety. The field app keeps reporting through /api/incidents.
const router = Router();

const view = requirePermission('safety.view');
const report = requirePermission('safety.report');
const manage = requirePermission('safety.manage');

router.use(protect);

// Pickers: projects in the caller's scope, a project's people, and active employees (PPE, attendance)
router.get('/lookups/projects', view, listProjectOptions('safety.manage'));
router.get('/lookups/projects/:projectId/people', view, listProjectPeople('safety.manage'));
router.get('/lookups/employees', view, listEmployeeOptions);

// Incidents (?project ?status ?classification ?severity ?category ?from ?to ?mine=actions ?overdue ?q)
router.get('/incidents', view, listIncidents);
router.get('/incidents/:id', view, getIncident);
// Report an incident from the web (same rules and escalation as the field app)
router.post('/incidents', report, validateCsrfToken, reportIncident);
// Classification, lost-time days, severity and project
router.put('/incidents/:id/classification', manage, validateCsrfToken, classifyIncident);
// Investigation findings, root cause and actions (complete: true finishes it)
router.put('/incidents/:id/investigation', manage, validateCsrfToken, saveInvestigation);
// Action owner, or a safety manager, marks an investigation action done or open
router.put('/incidents/:id/actions/:actionId', view, validateCsrfToken, updateInvestigationAction);
// acknowledged / investigating / resolved / closed
router.post('/incidents/:id/status', manage, validateCsrfToken, setIncidentStatus);
// Photo (multipart field 'file', JPEG/PNG/WebP up to 10 MB)
router.post('/incidents/:id/photos', report, uploadLimiter, validateCsrfToken, receiveFile, uploadIncidentPhotoBySafety);
router.get('/incidents/:id/photos/:photoId', view, getIncidentPhotoForSafety);

// Permits to work (?project ?status|open ?type ?expired=true ?from ?to ?q)
router.get('/permits', view, listPermits);
router.get('/permits/:id', view, getPermit);
router.post('/permits', report, validateCsrfToken, requestPermit);
// Edit while awaiting approval (requester or safety manager)
router.put('/permits/:id', report, validateCsrfToken, updatePermit);
router.post('/permits/:id/approve', manage, validateCsrfToken, approvePermit);
// Tick or clear precautions: { items: [{ _id, checked }] }
router.put('/permits/:id/precautions', report, validateCsrfToken, checkPrecautions);
router.post('/permits/:id/activate', report, validateCsrfToken, activatePermit);
router.post('/permits/:id/close', report, validateCsrfToken, closePermit);
// Requester withdraws a request; a safety manager cancels any open permit
router.post('/permits/:id/cancel', report, validateCsrfToken, cancelPermit);

// Toolbox talks (?project ?from ?to ?q)
router.get('/toolbox-talks', view, listToolboxTalks);
router.get('/toolbox-talks/:id', view, getToolboxTalk);
router.post('/toolbox-talks', report, validateCsrfToken, createToolboxTalk);
router.put('/toolbox-talks/:id', report, validateCsrfToken, updateToolboxTalk);
router.post('/toolbox-talks/:id/photos', report, uploadLimiter, validateCsrfToken, receiveFile, uploadToolboxTalkPhoto);
router.get('/toolbox-talks/:id/photos/:photoId', view, getToolboxTalkPhoto);

// Safety audits and inspections (?project ?status ?type ?from ?to ?mine=actions ?overdue ?q)
router.get('/audits', view, listAudits);
router.get('/audits/:id', view, getAudit);
router.post('/audits', manage, validateCsrfToken, createAudit);
router.put('/audits/:id', manage, validateCsrfToken, updateAudit);
// Lock the checklist once every item is answered
router.post('/audits/:id/complete', manage, validateCsrfToken, completeAudit);
// Corrective action on a non-compliant item
router.post('/audits/:id/items/:itemId/action', manage, validateCsrfToken, raiseAuditAction);
// Action owner, or a safety manager, marks it done or open
router.put('/audits/:id/items/:itemId/action', view, validateCsrfToken, updateAuditAction);
// Observation photo (multipart field 'file', optional form field 'item')
router.post('/audits/:id/photos', manage, uploadLimiter, validateCsrfToken, receiveFile, uploadAuditPhoto);
router.get('/audits/:id/photos/:photoId', view, getAuditPhoto);

// PPE issue register (?employee ?item ?project ?from ?to)
router.get('/ppe', view, listPpeIssues);
router.post('/ppe', manage, validateCsrfToken, createPpeIssue);
router.put('/ppe/:id', manage, validateCsrfToken, updatePpeIssue);

// Man-hours per project and month, for LTIFR (?project ?year)
router.get('/man-hours', view, listManHours);
// Upsert by project + month
router.put('/man-hours', manage, validateCsrfToken, saveManHours);
router.delete('/man-hours/:id', manage, validateCsrfToken, deleteManHours);

// Incident frequency per project and month, LTIFR, open permits (?project ?from ?to as YYYY-MM)
router.get('/reports/summary', view, reportRateLimiter, safetySummary);

export default router;
