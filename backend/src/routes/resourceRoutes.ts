import express from 'express';
import * as resourceController from '../controllers/resourceController';
import { protect } from '../middleware/auth.middleware';
import { requireAnyPermission } from '../middleware/rbac.middleware';

const router = express.Router();

const canView = requireAnyPermission(['resources.view', 'resources.manage']);
const canManage = requireAnyPermission(['resources.manage']);

router.use(protect);

// Resource Allocation routes
router.post('/allocations', canManage, resourceController.allocateResource);
router.get('/allocations', canView, resourceController.getResourceAllocations);
router.put('/allocations/:id', canManage, resourceController.updateResourceAllocation);
router.delete('/allocations/:id', canManage, resourceController.deleteResourceAllocation);
router.get('/utilization', canView, resourceController.getResourceUtilization);
router.get('/conflicts', canView, resourceController.detectResourceConflicts);
router.get('/capacity-planning', canView, resourceController.getCapacityPlanning);
router.get('/time-tracking', canView, resourceController.getTimeTracking);

// Enhanced Skill Matrix routes
router.get('/skill-matrix', canView, resourceController.getSkillMatrix);
// Edits an Employee's skills: resource managers or HR editors.
router.put('/skill-matrix/:employeeId/skills', requireAnyPermission(['resources.manage', 'employees.edit']), resourceController.updateEmployeeSkill);
router.get('/skill-gap-analysis', canView, resourceController.getSkillGapAnalysis);
router.get('/project-skill-match/:projectId', canView, resourceController.getProjectSkillMatch);
router.get('/skill-distribution', canView, resourceController.getSkillDistribution);
router.get('/skill-strength', canView, resourceController.getSkillStrengthAnalysis);

// Enhanced allocation management routes
router.get('/allocation-conflicts', canView, resourceController.getAllocationConflicts);
router.get('/employee-summary', canView, resourceController.getEmployeeSummary);
router.post('/export-allocations', canView, resourceController.exportAllocations);
router.put('/bulk-update', canManage, resourceController.bulkUpdateAllocations);
router.get('/gantt-data', canView, resourceController.getGanttData);
router.post('/validate-allocation', canView, resourceController.validateAllocation);

export default router;
