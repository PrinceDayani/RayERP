import { Request, Router } from 'express';
import rateLimit from 'express-rate-limit';
import { protect } from '../../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware';
import { validateCsrfToken } from '../../middleware/csrf.middleware';
import { CONTRACT_PERMISSIONS as P } from './contractsHelpers';
import { getProjectLookups, getProjectProgress } from './projectContractsController';
import { cancelAdvance, createAdvance, getContractSettings, listAdvances, updateContractSettings } from './contractSettingsController';
import {
  createMeasurement, deleteMeasurement, deleteMeasurementPhoto, getMeasurement, getMeasurementPhoto, listMeasurements,
  receiveMeasurementPhoto, rejectMeasurement, reopenMeasurement, submitMeasurement, updateMeasurement, uploadMeasurementPhoto,
  verifyMeasurement
} from './measurementController';
import {
  cancelRaBill, certifyRaBill, createRaBill, deleteRaBill, getRaBill, listRaBills, previewRaBill, raBillAnnexure,
  recordRaReceipt, returnRaBill, submitRaBill, updateRaBill
} from './raBillController';
import {
  approveSubBill, cancelSubBill, createSubBill, deleteSubBill, getSubBill, listSubBills, paySubBill, previewSubBill,
  returnSubBill, subBillAnnexure, submitSubBill, updateSubBill
} from './subcontractBillController';
import { createLabour, deleteLabour, labourSummary, listLabour, updateLabour } from './labourController';

const MEASURE_READ = [P.MEASURE, P.VERIFY, P.RA_MANAGE, P.RA_APPROVE, P.SUB_MANAGE, P.SUB_APPROVE];
const RA_READ = [P.RA_MANAGE, P.RA_APPROVE];
const SUB_READ = [P.SUB_MANAGE, P.SUB_APPROVE];
const LABOUR_READ = [P.LABOUR, P.SUB_MANAGE, P.SUB_APPROVE];
const ANY_CONTRACTS = ['projects.view', ...MEASURE_READ, P.LABOUR];

const read = (permissions: string[]) => requireAnyPermission(permissions);
const write = (permission: string) => [requirePermission(permission), validateCsrfToken];
const writeAny = (permissions: string[]) => [requireAnyPermission(permissions), validateCsrfToken];

// Keyed by account rather than IP: a whole site's phones can share one carrier IP.
const photoUploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  keyGenerator: (req: Request) => String(req.user?._id ?? req.ip),
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many photo uploads. Please try again later.' }
});

const router = Router();
router.use(protect);

// Pickers for the contracts pages: measurable BOQs and items, work orders and items, project people
router.get('/projects/:projectId/lookups', read(ANY_CONTRACTS), getProjectLookups);
// Quantity-based progress and earned value: per BOQ item and in total, with billed, certified and cost to date
router.get('/projects/:projectId/progress', requirePermission('projects.view'), getProjectProgress);
// Contract terms that new client RA bills start from (retention, recovery, TDS, cess, SD, GST, client GSTIN)
router.get('/projects/:projectId/settings', read([...RA_READ, 'projects.view']), getContractSettings);
router.put('/projects/:projectId/settings', ...write(P.RA_MANAGE), updateContractSettings);

// Client mobilisation advances: list, record (posts Dr Bank, Cr Advances from Clients), cancel (reverses)
router.get('/advances', read(RA_READ), listAdvances);
router.post('/advances', ...write(P.RA_MANAGE), createAdvance);
router.post('/advances/:id/cancel', ...write(P.RA_MANAGE), cancelAdvance);

// Measurement book: list (?project=, status, scope, workOrder, boqItemId, billed) and record
router.get('/measurements', read(MEASURE_READ), listMeasurements);
router.post('/measurements', ...write(P.MEASURE), createMeasurement);
// One entry: read, edit or delete while draft or rejected
router.get('/measurements/:id', read(MEASURE_READ), getMeasurement);
router.put('/measurements/:id', ...write(P.MEASURE), updateMeasurement);
router.delete('/measurements/:id', ...write(P.MEASURE), deleteMeasurement);
// Workflow: submit, then verify (adds to the BOQ item's executed quantity) or reject; reopen an unbilled verified entry
router.post('/measurements/:id/submit', ...write(P.MEASURE), submitMeasurement);
router.post('/measurements/:id/verify', ...write(P.VERIFY), verifyMeasurement);
router.post('/measurements/:id/reject', ...write(P.VERIFY), rejectMeasurement);
router.post('/measurements/:id/reopen', ...write(P.VERIFY), reopenMeasurement);
// Photos: upload (multipart field "photo", JPEG/PNG/WebP up to 5 MB), authenticated download, remove
router.post('/measurements/:id/photos', ...write(P.MEASURE), photoUploadLimiter, receiveMeasurementPhoto, uploadMeasurementPhoto);
router.get('/measurements/:id/photos/:photoId', read(MEASURE_READ), getMeasurementPhoto);
router.delete('/measurements/:id/photos/:photoId', ...write(P.MEASURE), deleteMeasurementPhoto);

// Client RA bills: list (?project=), preview a period without saving, create a draft
router.get('/ra-bills', read(RA_READ), listRaBills);
router.post('/ra-bills/preview', ...write(P.RA_MANAGE), previewRaBill);
router.post('/ra-bills', ...write(P.RA_MANAGE), createRaBill);
// One bill, and the measurement annexure for printing
router.get('/ra-bills/:id', read(RA_READ), getRaBill);
router.get('/ra-bills/:id/annexure', read(RA_READ), raBillAnnexure);
// Draft: edit deductions or period (recomputed), delete, submit (numbers it and marks measurements billed)
router.put('/ra-bills/:id', ...write(P.RA_MANAGE), updateRaBill);
router.delete('/ra-bills/:id', ...write(P.RA_MANAGE), deleteRaBill);
router.post('/ra-bills/:id/submit', ...write(P.RA_MANAGE), submitRaBill);
// Approver: return to draft, or certify (certified quantities; posts the bill to the ledger)
router.post('/ra-bills/:id/return', ...write(P.RA_APPROVE), returnRaBill);
router.post('/ra-bills/:id/certify', ...write(P.RA_APPROVE), certifyRaBill);
// Receipt against a certified bill (Dr Bank, Cr Receivables)
router.post('/ra-bills/:id/receipts', ...write(P.RA_MANAGE), recordRaReceipt);
// Cancel a submitted or certified bill (reverses its journal, frees its measurements)
router.post('/ra-bills/:id/cancel', ...writeAny(RA_READ), cancelRaBill);

// Subcontractor RA bills: list (?project=, workOrder), preview, create a draft
router.get('/subcontract-bills', read(SUB_READ), listSubBills);
router.post('/subcontract-bills/preview', ...write(P.SUB_MANAGE), previewSubBill);
router.post('/subcontract-bills', ...write(P.SUB_MANAGE), createSubBill);
// One bill, and its measurement annexure
router.get('/subcontract-bills/:id', read(SUB_READ), getSubBill);
router.get('/subcontract-bills/:id/annexure', read(SUB_READ), subBillAnnexure);
// Draft: edit, delete, submit
router.put('/subcontract-bills/:id', ...write(P.SUB_MANAGE), updateSubBill);
router.delete('/subcontract-bills/:id', ...write(P.SUB_MANAGE), deleteSubBill);
router.post('/subcontract-bills/:id/submit', ...write(P.SUB_MANAGE), submitSubBill);
// Approver: return to draft, or approve (posts the bill to the ledger)
router.post('/subcontract-bills/:id/return', ...write(P.SUB_APPROVE), returnSubBill);
router.post('/subcontract-bills/:id/approve', ...write(P.SUB_APPROVE), approveSubBill);
// Payment against an approved bill (Dr Payables, Cr Bank; updates the work order's paid total)
router.post('/subcontract-bills/:id/payments', ...write(P.SUB_APPROVE), paySubBill);
// Cancel a submitted or approved bill (reverses its journal, frees its measurements)
router.post('/subcontract-bills/:id/cancel', ...writeAny(SUB_READ), cancelSubBill);

// Contract labour: daily headcount per subcontractor (?project=, subcontractor, workOrder, month)
router.get('/labour', read(LABOUR_READ), listLabour);
// Monthly man-days and man-hours by subcontractor and trade (?project=&month=YYYY-MM)
router.get('/labour/summary', read(LABOUR_READ), labourSummary);
router.post('/labour', ...write(P.LABOUR), createLabour);
router.put('/labour/:id', ...write(P.LABOUR), updateLabour);
router.delete('/labour/:id', ...write(P.LABOUR), deleteLabour);

export default router;
