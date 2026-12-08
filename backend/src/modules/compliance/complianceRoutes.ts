import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { protect, requirePermission } from '../../middleware/auth.middleware';
import { validateCsrfToken } from '../../middleware/csrf.middleware';
import { receiveComplianceFile } from './complianceFiles';
import {
  addAttachment,
  addExtension,
  createInstrument,
  deleteAttachment,
  deleteInstrument,
  downloadAttachment,
  getDashboard,
  getInstrument,
  listInstruments,
  lookup,
  setInstrumentStatus,
  updateInstrument
} from './complianceController';

const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: { success: false, message: 'Too many uploads. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false
});

const VIEW = requirePermission('compliance.view');
const MANAGE = requirePermission('compliance.manage');

const router = Router();

router.use(protect);

// Exposure by bank, upcoming expiries, held vs released.
router.get('/dashboard', VIEW, getDashboard);

// Id and name of projects, tenders or contacts for the instrument form's pickers.
router.get('/lookups/:kind', MANAGE, lookup);

// Register: guarantees, insurance and licences, plus tenders' EMD / PBG as read-only rows.
router.get('/instruments', VIEW, listInstruments);
router.post('/instruments', MANAGE, validateCsrfToken, createInstrument);

// One instrument with its extensions and attachments.
router.get('/instruments/:id', VIEW, getInstrument);
router.put('/instruments/:id', MANAGE, validateCsrfToken, updateInstrument);
router.delete('/instruments/:id', MANAGE, validateCsrfToken, deleteInstrument);

// Release, invocation, reopening or marking expired.
router.post('/instruments/:id/status', MANAGE, validateCsrfToken, setInstrumentStatus);

// Record an extension (multipart: newValidTill, newClaimPeriodEnd?, note?, file?).
router.post('/instruments/:id/extensions', MANAGE, uploadLimiter, validateCsrfToken, receiveComplianceFile, addExtension);

// Attach a PDF or image (multipart: file, label?); download and delete one.
router.post('/instruments/:id/attachments', MANAGE, uploadLimiter, validateCsrfToken, receiveComplianceFile, addAttachment);
router.get('/instruments/:id/attachments/:attachmentId', VIEW, downloadAttachment);
router.delete('/instruments/:id/attachments/:attachmentId', MANAGE, validateCsrfToken, deleteAttachment);

export default router;
