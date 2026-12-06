//path: backend/src/routes/project.routes.ts

import { NextFunction, Request, Response, Router } from 'express';
import {
  getAllProjects,
  getProjectById,
  createProject,
  updateProject,
  deleteProject,
  getProjectStats,
  updateProjectStatus,
  addProjectMember,
  removeProjectMember,
  getProjectMembers,
  cloneProject as cloneProjectController,
  updateProjectRisks,
  calculateProjectProgress,
  recalculateProjectManHours,
  getProjectTemplates,
  addProjectInstruction,
  updateProjectInstruction,
  deleteProjectInstruction,
  getProjectsByView,
  createProjectFast,
  restoreProject,
  getProjectsMinimal,
  getUsersMinimal,
  getDepartmentsMinimal,
  requestProjectAccess,
  getProjectFacets
} from '../controllers/projectController';
import {
  listProjectPhases,
  createProjectPhase,
  reorderProjectPhases
} from '../controllers/projectPhaseController';
import { exportProjectAsTemplate } from '../controllers/projectTemplateController';
import { getSharedFiles } from '../controllers/projectFileController';

// Modular routes
import taskRoutes from '../modules/projects/tasks/taskRoutes';
import budgetRoutes from '../modules/projects/budget/budgetRoutes';
import timelineRoutes from '../modules/projects/timeline/timelineRoutes';
import fileRoutes from '../modules/projects/files/fileRoutes';
import financeRoutes from '../modules/projects/finance/financeRoutes';
import permissionRoutes from '../modules/projects/permissions/permissionRoutes';
import activityRoutes from '../modules/projects/activity/activityRoutes';
import { authenticateToken } from '../middleware/auth.middleware';
import { requirePermission, requireAnyPermission } from '../middleware/rbac.middleware';
import { checkProjectAccess } from '../middleware/projectAccess.middleware';
import { requireProjectPermission } from '../middleware/projectPermission.middleware';
import {
  validateObjectId,
  validateRequiredFields,
  validateProjectStatus,
  validatePriority,
  validateDateRange
} from '../middleware/validation.middleware';
import { strictLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();

// Apply authentication middleware to all project routes
router.use(authenticateToken);

// --- Fast/Optimized Routes ---
// Id/name pairs for dropdowns; avoids fetching full project documents.
router.get('/minimal', requirePermission('projects.view'), getProjectsMinimal);
// Assignable users for team/manager/assignee pickers (these refs are User).
router.get('/users/minimal', requirePermission('projects.view'), getUsersMinimal);
router.get('/departments/minimal', requirePermission('projects.view'), getDepartmentsMinimal);
// Static two-segment paths are declared before the /:id routers that would otherwise capture them.
router.get('/templates/list', getProjectTemplates);
router.get('/shared/files', getSharedFiles);

// --- Core Project Routes ---
router.get('/stats', requirePermission('projects.view'), getProjectStats);
router.get('/by-view', requirePermission('projects.view'), getProjectsByView);
// Client/city filter options and per-client totals for the project list.
router.get('/facets', requirePermission('projects.view'), getProjectFacets);
router.get('/', requirePermission('projects.view'), getAllProjects);
router.get('/:id', validateObjectId(), requirePermission('projects.view'), checkProjectAccess, getProjectById);
router.post('/',
  requirePermission('projects.create'),
  validateRequiredFields(['name', 'description', 'startDate', 'endDate']),
  validateProjectStatus,
  validatePriority,
  validateDateRange,
  createProject
);
// Archiving or cancelling needs projects.archive; any other edit or status change needs projects.edit.
const requireStatusChangePermission = (req: Request, res: Response, next: NextFunction) =>
  requireProjectPermission(['archived', 'cancelled'].includes(req.body?.status) ? 'projects.archive' : 'projects.edit')(req, res, next);

router.put('/:id',
  validateObjectId(),
  requireStatusChangePermission,
  validateProjectStatus,
  validatePriority,
  validateDateRange,
  updateProject
);
router.delete('/:id', validateObjectId(), requirePermission('projects.delete'), deleteProject);
// Restores a soft-deleted project.
router.post('/:id/restore', validateObjectId(), requirePermission('projects.delete'), restoreProject);
// Asks the project's owner and managers for an assignment. Grants nothing itself.
router.post('/:id/access-request',
  validateObjectId(),
  strictLimiter,
  requirePermission('projects.view'),
  validateRequiredFields(['reason']),
  requestProjectAccess
);
router.patch('/:id/status',
  validateObjectId(),
  checkProjectAccess,
  validateRequiredFields(['status']),
  validateProjectStatus,
  requireStatusChangePermission,
  updateProjectStatus
);

// --- Modular Routes ---
router.use('/:id/tasks', taskRoutes);
router.use('/:id/budget', budgetRoutes);
router.use('/:id/timeline', timelineRoutes);
router.use('/:id/files', fileRoutes);
router.use('/:id/finance', financeRoutes);
router.use('/:id/permissions', permissionRoutes);
router.use('/:id/activity', activityRoutes);

// --- Member Management Routes ---
router.get('/:id/members', validateObjectId(), checkProjectAccess, getProjectMembers);
router.post('/:id/members',
  validateObjectId(),
  requireProjectPermission('projects.manage_team', true),
  validateRequiredFields(['memberId']),
  addProjectMember
);
router.delete('/:id/members/:memberId',
  validateObjectId('id'),
  validateObjectId('memberId'),
  requireProjectPermission('projects.manage_team', true),
  removeProjectMember
);



// --- Template & Cloning Routes ---
router.post('/:id/clone', validateObjectId(), requirePermission('projects.create'), cloneProjectController);
router.get('/:id/export-template', validateObjectId(), checkProjectAccess, exportProjectAsTemplate);

// --- Instructions Management Routes ---
router.post('/:id/instructions',
  validateObjectId(),
  checkProjectAccess,
  validateRequiredFields(['title', 'content']),
  addProjectInstruction
);
router.put('/:id/instructions/:instructionId',
  validateObjectId('id'),
  validateObjectId('instructionId'),
  checkProjectAccess,
  updateProjectInstruction
);
router.delete('/:id/instructions/:instructionId',
  validateObjectId('id'),
  validateObjectId('instructionId'),
  checkProjectAccess,
  deleteProjectInstruction
);

// --- Phase Routes (milestones live on phases) ---
router.get('/:id/phases', validateObjectId(), checkProjectAccess, requirePermission('projects.view'), listProjectPhases);
router.post('/:id/phases', validateObjectId(), checkProjectAccess, requirePermission('projects.manage_phases'), createProjectPhase);
router.put('/:id/phases/reorder', validateObjectId(), checkProjectAccess, requirePermission('projects.manage_phases'), reorderProjectPhases);

// --- Risk Management Routes ---
router.put('/:id/risks', validateObjectId(), checkProjectAccess, updateProjectRisks);
router.post('/:id/calculate-progress', validateObjectId(), checkProjectAccess, calculateProjectProgress);
// Recompute planned vs actual man-hours from tasks, allocations, daily reports and attendance
router.post('/:id/man-hours/recalculate', validateObjectId(), checkProjectAccess, recalculateProjectManHours);

export default router;