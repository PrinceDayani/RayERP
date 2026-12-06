//path: backend/src/routes/task.routes.ts
import { Router } from 'express';
import {
  getAllTasks,
  getTasksMinimal,
  getTaskById,
  createTask,
  updateTask,
  deleteTask,
  addTaskComment,
  getTaskTimeline,
  addTimelineEntry,
  updateTaskStatus,
  cloneTask,
  bulkUpdateTasks,
  addWatcher,
  removeWatcher,
  getTaskTemplates,
  createFromTemplate,
  saveAsTemplate,
  updateTemplate,
  deleteTemplate,
  startTimeTracking,
  stopTimeTracking,
  addAttachment,
  downloadAttachment,
  removeAttachment,
  addTag,
  removeTag,
  addCustomField,
  removeCustomField,
  updateCustomField,
  requestTaskAccess
} from '../controllers/taskController';
import {
  addSubtask,
  addChecklistItem,
  updateChecklistItem,
  getSubtaskProgress,
  deleteChecklistItem,
  deleteSubtask
} from '../controllers/taskSubtaskController';
import {
  addDependency,
  removeDependency,
  getDependencyGraph,
  getCriticalPath,
  checkBlockedTasks
} from '../controllers/taskDependencyController';
import { setRecurring } from '../controllers/taskRecurringController';
import {
  advancedSearch,
  saveSearch,
  getSavedSearches,
  deleteSavedSearch,
  getSearchSuggestions
} from '../controllers/taskSearchController';
import {
  getCalendarView,
  getTimelineView,
  exportICalendar
} from '../controllers/taskCalendarController';
import {
  getTaskAnalytics,
  getProductivityMetrics,
  getProjectAnalytics
} from '../controllers/taskAnalyticsController';
import {
  getGanttChartData,
  updateGanttTask
} from '../controllers/taskGanttController';
import {
  bulkDelete,
  bulkAssign,
  bulkStatusChange,
  bulkPriorityChange,
  bulkAddTags,
  bulkSetDueDate,
  bulkClone
} from '../controllers/taskBulkController';
import { NextFunction, Request, Response } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middleware/rbac.middleware';
import { requireNewTaskProjectAccess, requireTaskAccess, requireTaskPermission } from '../middleware/taskPermission.middleware';
import { upload } from '../middleware/upload.middleware';
import {
  validateObjectId,
  validateRequiredFields,
  validateTaskStatus,
  validatePriority
} from '../middleware/validation.middleware';
import { strictLimiter } from '../middleware/rateLimiter.middleware';

const router = Router();

router.use(authenticateToken);

// Creating a task for someone else also needs tasks.assign.
const requireAssignWhenDelegating = (req: Request, res: Response, next: NextFunction) => {
  const assignee = req.body?.assignedTo;
  if (!assignee || String(assignee) === String(req.user?._id)) return next();
  return requireTaskPermission('tasks.assign')(req, res, next);
};

// Express matches routes in declaration order, so every static path is declared
// before the /:id routes, which would otherwise capture it and fail id validation.

router.get('/stats', requirePermission('tasks.view'), async (req, res) => {
  try {
    const { getTaskStats } = await import('../utils/taskUtils');
    const stats = await getTaskStats();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching task stats', error });
  }
});

// Id/title pairs for dropdowns.
router.get('/minimal', requirePermission('tasks.view'), getTasksMinimal);
router.get('/', requireAnyPermission(['tasks.view', 'tasks.view_all']), getAllTasks);
router.post('/', 
  requireTaskPermission('tasks.create', false),
  requireAssignWhenDelegating,
  requireNewTaskProjectAccess,
  validateRequiredFields(['title', 'description', 'assignedTo', 'assignedBy']),
  validateTaskStatus,
  validatePriority,
  createTask
);

// Templates
router.get('/templates/all', getTaskTemplates);
router.post('/templates/:id/create', validateObjectId(), requirePermission('tasks.create'), createFromTemplate);
router.put('/templates/:id', validateObjectId(), requirePermission('tasks.edit'), requireTaskAccess, updateTemplate);
router.delete('/templates/:id', validateObjectId(), requirePermission('tasks.delete'), requireTaskAccess, deleteTemplate);

// Dependency graph
router.get('/dependencies/graph', getDependencyGraph);
router.get('/dependencies/critical-path', getCriticalPath);

// Search
router.get('/search', advancedSearch);
router.post('/search/saved', validateRequiredFields(['name', 'filters']), saveSearch);
router.get('/search/saved', getSavedSearches);
router.delete('/search/saved/:id', validateObjectId(), deleteSavedSearch);
router.get('/search/suggestions', getSearchSuggestions);

// Calendar & Timeline
router.get('/calendar/view', getCalendarView);
router.get('/calendar/timeline', getTimelineView);
router.get('/calendar/export', exportICalendar);

// Analytics
router.get('/analytics', getTaskAnalytics);
router.get('/analytics/productivity', getProductivityMetrics);
router.get('/analytics/project', getProjectAnalytics);

// Gantt Chart
router.get('/gantt', getGanttChartData);
router.patch('/gantt/:id', validateObjectId(), requirePermission('tasks.edit'), updateGanttTask);

// Bulk Operations: the permission is checked here, access to each task in the controller.
router.patch('/bulk', requireAnyPermission(['tasks.edit', 'tasks.change_status', 'tasks.assign']), validateRequiredFields(['taskIds', 'updates']), bulkUpdateTasks);
router.delete('/bulk/delete', requirePermission('tasks.delete'), validateRequiredFields(['taskIds']), bulkDelete);
router.patch('/bulk/assign', requirePermission('tasks.assign'), validateRequiredFields(['taskIds', 'assignedTo']), bulkAssign);
router.patch('/bulk/status', requireAnyPermission(['tasks.change_status', 'tasks.edit']), validateRequiredFields(['taskIds', 'status']), bulkStatusChange);
router.patch('/bulk/priority', requirePermission('tasks.edit'), validateRequiredFields(['taskIds', 'priority']), bulkPriorityChange);
router.patch('/bulk/tags', requirePermission('tasks.edit'), validateRequiredFields(['taskIds', 'tags']), bulkAddTags);
router.patch('/bulk/due-date', requirePermission('tasks.edit'), validateRequiredFields(['taskIds', 'dueDate']), bulkSetDueDate);
router.post('/bulk/clone', requirePermission('tasks.create'), validateRequiredFields(['taskIds']), bulkClone);

// --- Single-task routes: each checks access to the task, except GET /:id (which returns a
// reduced view for department access) and the access request. ---
router.get('/:id', validateObjectId(), requirePermission('tasks.view'), getTaskById);
router.put('/:id', 
  validateObjectId(),
  requireTaskAccess,
  requirePermission('tasks.edit'),
  validateTaskStatus,
  validatePriority,
  updateTask
);
router.delete('/:id', validateObjectId(), requireTaskAccess, requirePermission('tasks.delete'), deleteTask);
router.post('/:id/comments', 
  validateObjectId(),
  requireTaskAccess,
  validateRequiredFields(['comment', 'user']),
  addTaskComment
);
router.get('/:id/timeline', validateObjectId(), requireTaskAccess, getTaskTimeline);
// The entry's author is the authenticated user.
router.post('/:id/timeline', 
  validateObjectId(),
  requireTaskAccess,
  validateRequiredFields(['type', 'description']),
  addTimelineEntry
);
router.patch('/:id/status', 
  validateObjectId(),
  requireTaskAccess,
  requireTaskPermission('tasks.change_status', true),
  validateRequiredFields(['status']),
  validateTaskStatus,
  updateTaskStatus
);

router.post('/:id/clone', validateObjectId(), requireTaskAccess, requirePermission('tasks.create'), cloneTask);
// Asks the parent project's owner and managers for an assignment. Grants nothing itself.
router.post('/:id/access-request',
  validateObjectId(),
  strictLimiter,
  validateRequiredFields(['reason']),
  requestTaskAccess
);
router.post('/:id/watchers', validateObjectId(), requireTaskAccess, validateRequiredFields(['userId']), addWatcher);
router.delete('/:id/watchers', validateObjectId(), requireTaskAccess, validateRequiredFields(['userId']), removeWatcher);
router.post('/:id/templates/save', validateObjectId(), requireTaskAccess, validateRequiredFields(['templateName']), saveAsTemplate);

router.post('/:id/time/start', validateObjectId(), requireTaskAccess, validateRequiredFields(['user']), startTimeTracking);
router.post('/:id/time/stop', validateObjectId(), requireTaskAccess, validateRequiredFields(['user']), stopTimeTracking);
router.post('/:id/attachments', validateObjectId(), requireTaskAccess, upload.single('file'), addAttachment);
router.delete('/:id/attachments/:attachmentId', validateObjectId(), requireTaskAccess, removeAttachment);
// Authenticated download; task attachments are not served statically.
router.get('/:id/attachments/:attachmentId/download', validateObjectId(), validateObjectId('attachmentId'), requireTaskAccess, downloadAttachment);
router.post('/:id/tags', validateObjectId(), requireTaskAccess, validateRequiredFields(['name']), addTag);
router.delete('/:id/tags', validateObjectId(), requireTaskAccess, validateRequiredFields(['name']), removeTag);

// Subtasks & Checklist
router.post('/:id/subtasks', validateObjectId(), requireTaskAccess, validateRequiredFields(['title', 'description', 'assignedTo', 'assignedBy']), addSubtask);
router.delete('/:id/subtasks/:subtaskId', validateObjectId(), requireTaskAccess, deleteSubtask);
router.post('/:id/checklist', validateObjectId(), requireTaskAccess, validateRequiredFields(['text']), addChecklistItem);
router.patch('/:id/checklist', validateObjectId(), requireTaskAccess, validateRequiredFields(['itemId', 'completed']), updateChecklistItem);
router.delete('/:id/checklist/:itemId', validateObjectId(), requireTaskAccess, deleteChecklistItem);
router.get('/:id/subtasks/progress', validateObjectId(), requireTaskAccess, getSubtaskProgress);

// Dependencies
router.post('/:id/dependencies', validateObjectId(), requireTaskAccess, validateRequiredFields(['dependsOn']), addDependency);
router.delete('/:id/dependencies/:dependencyId', validateObjectId(), requireTaskAccess, removeDependency);
router.get('/:id/dependencies/blocked', validateObjectId(), requireTaskAccess, checkBlockedTasks);

// Recurring
router.post('/:id/recurring', validateObjectId(), requireTaskAccess, validateRequiredFields(['pattern', 'enabled']), setRecurring);

// Custom Fields
router.post('/:id/custom-fields', validateObjectId(), requireTaskAccess, validateRequiredFields(['fieldName', 'fieldType']), addCustomField);
router.delete('/:id/custom-fields/:fieldName', validateObjectId(), requireTaskAccess, removeCustomField);
router.patch('/:id/custom-fields/:fieldName', validateObjectId(), requireTaskAccess, validateRequiredFields(['value']), updateCustomField);

export default router;