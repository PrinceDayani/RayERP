import { Router } from 'express';
import { protect } from '../../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../../middleware/rbac.middleware';
import { validateCsrfToken } from '../../middleware/csrf.middleware';
import { PLANT_PERMISSIONS as P } from './plantHelpers';
import {
  listEquipment, getEquipment, createEquipment, updateEquipment, setEquipmentStatus, saveDocument, deleteDocument
} from './equipmentController';
import { listDeployments, deployEquipment, updateDeployment, releaseDeployment, deleteDeployment } from './deploymentController';
import { listLogs, createLog, updateLog, deleteLog, approveLog, approveLogs, rejectLog, reopenLog } from './logController';
import { listHireBills, getHireBill, previewHireBill, createHireBill, postHireBill, cancelHireBill } from './hireBillController';
import {
  listPlans, createPlan, updatePlan, deletePlan, listDueServices, listServices, createService, deleteService,
  listBreakdowns, reportBreakdown, resolveBreakdown
} from './maintenanceController';
import {
  utilisationReport, plantCostReport, expiringDocumentsReport, lookupProjects, lookupVendors, lookupOperators, lookupEquipment
} from './reportController';

const router = Router();

router.use(protect);

const view = requirePermission(P.VIEW);
const manage = [requirePermission(P.MANAGE), validateCsrfToken];
const log = [requirePermission(P.LOG), validateCsrfToken];
const approve = [requirePermission(P.APPROVE), validateCsrfToken];
const billing = [requireAnyPermission([P.MANAGE, P.APPROVE]), validateCsrfToken];

// Pickers: projects the user can work on, vendor contacts, operators and machines.
router.get('/lookups/projects', view, lookupProjects);
router.get('/lookups/vendors', view, lookupVendors);
router.get('/lookups/operators', view, lookupOperators);
router.get('/lookups/equipment', view, lookupEquipment);

// Equipment register: list, detail, register, edit.
router.get('/equipment', view, listEquipment);
router.get('/equipment/:id', view, getEquipment);
router.post('/equipment', ...manage, createEquipment);
router.put('/equipment/:id', ...manage, updateEquipment);
// Manual status: available (back in service), under-maintenance or disposed.
router.patch('/equipment/:id/status', ...manage, setEquipmentStatus);
// Insurance, fitness, PUC and permit: one current entry per type.
router.put('/equipment/:id/documents/:type', ...manage, saveDocument);
router.delete('/equipment/:id/documents/:type', ...manage, deleteDocument);

// Deployments to projects; deploy and release update the machine's status.
router.get('/deployments', view, listDeployments);
router.post('/deployments', ...manage, deployEquipment);
router.put('/deployments/:id', ...manage, updateDeployment);
router.post('/deployments/:id/release', ...manage, releaseDeployment);
router.delete('/deployments/:id', ...manage, deleteDeployment);

// Daily logbook: site staff enter, approvers approve (posting fuel) or reject.
router.get('/logs', view, listLogs);
router.post('/logs', ...log, createLog);
router.post('/logs/approve', ...approve, approveLogs);
router.put('/logs/:id', ...log, updateLog);
router.delete('/logs/:id', ...log, deleteLog);
router.post('/logs/:id/approve', ...approve, approveLog);
router.post('/logs/:id/reject', ...approve, rejectLog);
// Approved and unbilled log back to submitted, reversing its fuel posting.
router.post('/logs/:id/reopen', ...approve, reopenLog);

// Hire bills for hired equipment: preview, draft (reserves logs), post to the ledger, cancel.
router.get('/hire-bills', view, listHireBills);
router.post('/hire-bills/preview', ...billing, previewHireBill);
router.post('/hire-bills', ...billing, createHireBill);
router.get('/hire-bills/:id', view, getHireBill);
router.post('/hire-bills/:id/post', ...approve, postHireBill);
router.post('/hire-bills/:id/cancel', ...approve, cancelHireBill);

// Maintenance: plans, services due, service records and the breakdown register.
router.get('/maintenance/plans', view, listPlans);
router.post('/maintenance/plans', ...manage, createPlan);
router.put('/maintenance/plans/:id', ...manage, updatePlan);
router.delete('/maintenance/plans/:id', ...manage, deletePlan);
router.get('/maintenance/due', view, listDueServices);
router.get('/maintenance/services', view, listServices);
router.post('/maintenance/services', ...manage, createService);
router.delete('/maintenance/services/:id', ...manage, deleteService);
router.get('/maintenance/breakdowns', view, listBreakdowns);
// Site staff report breakdowns; managers resolve them.
router.post('/maintenance/breakdowns', ...log, reportBreakdown);
router.post('/maintenance/breakdowns/:id/resolve', ...manage, resolveBreakdown);

// Reports: utilisation, plant cost per project per month, expiring documents.
router.get('/reports/utilisation', view, utilisationReport);
router.get('/reports/plant-cost', view, plantCostReport);
router.get('/reports/expiring-documents', view, expiringDocumentsReport);

export default router;
