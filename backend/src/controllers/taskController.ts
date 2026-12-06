//path: backend/src/controllers/taskController.ts

import { Request, Response } from 'express';
import Task from '../models/Task';
import Project from '../models/Project';
import { createTimelineEvent, getEntityTimeline } from '../utils/timelineHelper';
import { logger } from '../utils/logger';
import mongoose from 'mongoose';
import { parseListParams, escapeRegex } from '../utils/helpers';
import * as taskService from '../services/taskService';
import { TaskServiceError } from '../services/taskService';
import { emitToTaskAudience, resolveProjectAccess } from '../middleware/projectAccess.middleware';
import { resolveBulkTaskAccess, taskScopeFilter } from '../middleware/taskPermission.middleware';
import { hasAnyPermission, hasPermission, isAdmin } from '../utils/effectivePermissions';
import NotificationEmitter from '../utils/notificationEmitter';
import { UPLOADS_DIR, resolveUploadUrl } from '../middleware/upload.middleware';
import { parseAccessRequestBody } from './projectController';

const actorOf = (req: Request) => ({
  userId: req.user!._id.toString(),
  userName: req.user?.name
});

const fail = (res: Response, error: any, fallback: string) => {
  if (error instanceof TaskServiceError) {
    return res.status(error.status).json({ success: false, message: error.message });
  }
  logger.error(fallback, { message: error?.message });
  return res.status(500).json({ success: false, message: fallback });
};

const ok = (res: Response, data: any, status = 200) =>
  res.status(status).json({ success: true, data });

const TASK_SORT_MAP: Record<string, Record<string, 1 | -1>> = {
  dueDate: { dueDate: 1 },
  created: { createdAt: -1 },
  recent: { updatedAt: -1 },
  title: { title: 1 },
  order: { order: 1 }
};

// Unpaginated list calls return at most this many rows.
const UNPAGINATED_LIST_CAP = 500;

const TASK_LIST_POPULATE = [
  { path: 'project', select: 'name' },
  { path: 'assignedTo', select: 'name email' },
  { path: 'assignedBy', select: 'name email' },
  { path: 'dependencies.taskId', select: 'title' },
  { path: 'subtasks', select: 'title status' },
  { path: 'parentTask', select: 'title' }
];

// Ids of soft-deleted projects, so their tasks stop surfacing in task lists.
// Project queries already exclude them, but a task can also be reached through
// assignedTo/assignedBy without going via its project.
const getDeletedProjectIds = async (): Promise<any[]> => {
  const ProjectModel = (await import('../models/Project')).default;
  const deleted = await ProjectModel.find({ deletedAt: { $ne: null } })
    .select('_id')
    .lean();
  return deleted.map(p => p._id);
};

const buildTaskFilter = (query: any, search: string | null) => {
  const filter: any = { isTemplate: { $ne: true } };

  const validStatuses = ['todo', 'in-progress', 'review', 'completed', 'blocked'];
  const validPriorities = ['low', 'medium', 'high', 'critical'];

  const statuses = String(query.status || '')
    .split(',')
    .map((s: string) => s.trim())
    .filter((s: string) => validStatuses.includes(s));
  if (statuses.length) filter.status = { $in: statuses };

  const priorities = String(query.priority || '')
    .split(',')
    .map((p: string) => p.trim())
    .filter((p: string) => validPriorities.includes(p));
  if (priorities.length) filter.priority = { $in: priorities };

  if (query.taskType === 'individual' || query.taskType === 'project') {
    filter.taskType = query.taskType;
  }

  if (typeof query.project === 'string' && mongoose.Types.ObjectId.isValid(query.project)) {
    filter.project = new mongoose.Types.ObjectId(query.project);
  }

  if (typeof query.assignedTo === 'string' && mongoose.Types.ObjectId.isValid(query.assignedTo)) {
    filter.assignedTo = new mongoose.Types.ObjectId(query.assignedTo);
  }

  if (query.overdue === 'true') {
    filter.dueDate = { $lt: new Date() };
    filter.status = filter.status
      ? { ...filter.status, $ne: 'completed' }
      : { $ne: 'completed' };
  }

  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$and = [{ $or: [{ title: pattern }, { description: pattern }] }];
  }

  return filter;
};

export const getAllTasks = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const { page, limit, skip, paginate, search, sort } = parseListParams(req.query, {
      sortMap: TASK_SORT_MAP,
      defaultSort: 'dueDate'
    });

    const filter: any = buildTaskFilter(req.query, search);

    const deletedProjectIds = await getDeletedProjectIds();
    if (deletedProjectIds.length) {
      filter.project = filter.project
        ? filter.project
        : { $nin: deletedProjectIds };
    }

    // Administrators and tasks.view_all holders see every task; everyone else sees
    // their own plus the tasks of projects they can access.
    const scope = await taskScopeFilter(user);
    if (scope.$or) {
      filter.$and = [...(filter.$and || []), scope];
    }

    const query = Task.find(filter).sort(sort).populate(TASK_LIST_POPULATE).lean();
    if (paginate) query.skip(skip).limit(limit);
    else query.limit(UNPAGINATED_LIST_CAP);

    const [tasks, total] = await Promise.all([
      query.exec(),
      paginate ? Task.countDocuments(filter) : Promise.resolve(0)
    ]);

    if (!paginate) {
      // Unparameterised calls keep the original bare-array contract.
      return res.json(tasks);
    }

    return res.json({
      success: true,
      data: tasks,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) }
    });
  } catch (error) {
    logger.error('Error fetching tasks', { message: (error as any)?.message });
    res.status(500).json({ message: 'Error fetching tasks', error });
  }
};

// Id/title pairs for pickers, mirroring /projects/minimal.
export const getTasksMinimal = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const filter: any = { isTemplate: { $ne: true }, ...(await taskScopeFilter(user)) };

    if (typeof req.query.project === 'string' && mongoose.Types.ObjectId.isValid(req.query.project)) {
      filter.project = new mongoose.Types.ObjectId(req.query.project);
    }

    const tasks = await Task.find(filter)
      .select('title status project')
      .sort({ title: 1 })
      .lean();

    res.json({ success: true, data: tasks });
  } catch (error) {
    logger.error('Error fetching minimal tasks', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error fetching tasks' });
  }
};

export const getTaskById = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    // Administrators and tasks.view_all holders get full access
    if ((await isAdmin(user)) || (await hasPermission(user, 'tasks.view_all'))) {
      const task = await Task.findById(req.params.id)
        .populate('project', 'name')
        .populate('assignedTo', 'name email')
        .populate('assignedBy', 'name email')
        .populate('comments.user', 'name email')
      .populate('subtasks', 'title status completed description')
      .populate('watchers', 'name email');
      
      if (!task) {
        return res.status(404).json({ message: 'Task not found' });
      }
      return res.json(task);
    }

    const task = await Task.findById(req.params.id)
      .populate('project', 'name')
      .populate('assignedTo', 'name email')
      .populate('assignedBy', 'name email')
      .populate('comments.user', 'name email')
      .populate('subtasks', 'title status completed description')
      .populate('watchers', 'name email');
    
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }

    const userIdStr = user._id.toString();

    // Check if user is assigned to this task
    const isAssigned = task.assignedTo &&
      ((task.assignedTo as any)._id?.toString() || task.assignedTo.toString()) === userIdStr;

    // Check if user has access to the project
    const Project = (await import('../models/Project')).default;
    const project = await Project.findById(task.project);
    const hasProjectAccess = !!project && (
      project.owner.toString() === userIdStr ||
      project.team?.some((t: any) => t.toString() === userIdStr) ||
      project.managers?.some((m: any) => m.toString() === userIdStr)
    );

    // Check if user created the task
    const isCreator = task.assignedBy &&
      ((task.assignedBy as any)._id?.toString() || task.assignedBy.toString()) === userIdStr;

    // For the optional HR-domain department fallback below
    const Employee = (await import('../modules/hr/employees/Employee')).default;
    const employee = await Employee.findOne({ user: user._id });
    
    // If assigned to task or project, return full details
    if (isAssigned || hasProjectAccess || isCreator) {
      return res.json(task);
    }
    
    // Check department permission for basic view
    if (!employee) {
      return res.status(403).json({ message: 'Access denied: You are not assigned to this task or project' });
    }

    const Department = (await import('../modules/hr/departments/Department')).default;
    const departmentNames = employee.departments || (employee.department ? [employee.department] : []);

    if (departmentNames.length > 0) {
      const departments = await Department.find({ name: { $in: departmentNames }, status: 'active' });
      const hasTaskViewPermission = departments.some(dept => 
        dept.permissions && dept.permissions.includes('tasks.view')
      );
      
      if (hasTaskViewPermission && project) {
        // Check if task's project belongs to user's department
        const projectDepartments = project.departments.map((d: any) => (d && typeof d === 'object' && d.name) ? d.name : d.toString());
        const hasAccessToDepartment = departmentNames.some(dept => projectDepartments.includes(dept));
        
        if (hasAccessToDepartment) {
          // Return basic task info only
          return res.json({
            _id: task._id,
            title: task.title,
            status: task.status,
            priority: task.priority,
            dueDate: task.dueDate,
            project: task.project,
            isBasicView: true
          });
        }
      }
    }
    
    return res.status(403).json({ message: 'Access denied: You are not assigned to this task or project' });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching task', error });
  }
};

export const createTask = async (req: Request, res: Response) => {
  try {
    const task = await taskService.createTask(req.body, actorOf(req));
    return ok(res, task, 201);
  } catch (error) {
    return fail(res, error, 'Error creating task');
  }
};

export const updateTask = async (req: Request, res: Response) => {
  try {
    const task = await taskService.updateTask(req.params.id, req.body, actorOf(req));
    return ok(res, task);
  } catch (error) {
    return fail(res, error, 'Error updating task');
  }
};

export const deleteTask = async (req: Request, res: Response) => {
  try {
    await taskService.deleteTask(req.params.id, actorOf(req));
    return ok(res, { message: 'Task deleted successfully' });
  } catch (error) {
    return fail(res, error, 'Error deleting task');
  }
};

export const addTaskComment = async (req: Request, res: Response) => {
  try {
    const { comment } = await taskService.addComment(
      req.params.id,
      req.body?.comment,
      actorOf(req),
      undefined,
      Array.isArray(req.body?.mentions) ? req.body.mentions : []
    );
    return ok(res, comment, 201);
  } catch (error) {
    return fail(res, error, 'Error adding comment');
  }
};

export const getTaskStats = async (req: Request, res: Response) => {
  try {
    const { getTaskStats } = await import('../utils/taskUtils');
    const stats = await getTaskStats();
    res.json(stats);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching task stats', error });
  }
};

export const getTaskTimeline = async (req: Request, res: Response) => {
  try {
    // Validate that the task exists
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }
    
    const timeline = await getEntityTimeline('task', req.params.id);
    res.json(timeline);
  } catch (error) {
    logger.error('Error fetching task timeline', { message: error?.message });
    res.status(500).json({ message: 'Error fetching task timeline', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const addTimelineEntry = async (req: Request, res: Response) => {
  try {
    const { type, description } = req.body;
    // The actor is always the authenticated user, never a client-supplied id.
    const user = req.user!._id.toString();
    
    if (!type || !description) {
      return res.status(400).json({ message: 'Type and description are required' });
    }
    
    // Validate that the task exists
    const task = await Task.findById(req.params.id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found' });
    }
    
    await createTimelineEvent(
      'task',
      req.params.id,
      type as any,
      'Manual Entry',
      description,
      user
    );
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, task, 'task:timeline:added', { 
      taskId: req.params.id, 
      entry: { type, description, user, timestamp: new Date() }
    });
    
    res.json({ message: 'Timeline entry added successfully' });
  } catch (error) {
    logger.error('Error adding timeline entry', { message: error?.message });
    res.status(400).json({ message: 'Error adding timeline entry', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const updateTaskStatus = async (req: Request, res: Response) => {
  try {
    const { task, oldStatus } = await taskService.updateTaskStatus(
      req.params.id,
      req.body?.status,
      actorOf(req)
    );

    const { RealTimeEmitter } = await import('../utils/realTimeEmitter');
    await RealTimeEmitter.emitDashboardStats();
    await RealTimeEmitter.emitActivityLog({
      type: 'task',
      message: `Task "${task.title}" status changed to ${task.status}`,
      user: req.user?.name || 'System',
      userId: req.user?._id?.toString(),
      metadata: { taskId: task._id, taskTitle: task.title, oldStatus, newStatus: task.status }
    });

    return ok(res, task);
  } catch (error) {
    return fail(res, error, 'Error updating task status');
  }
};

export const cloneTask = async (req: Request, res: Response) => {
  try {
    const clone = await taskService.cloneTask(req.params.id, actorOf(req));
    return ok(res, clone, 201);
  } catch (error) {
    return fail(res, error, 'Error cloning task');
  }
};

// Fields PATCH /tasks/bulk may set, and the permission each needs.
const BULK_UPDATE_FIELDS: Record<string, string[]> = {
  status: ['tasks.change_status', 'tasks.edit'],
  assignedTo: ['tasks.assign'],
  priority: ['tasks.edit'],
  dueDate: ['tasks.edit'],
  order: ['tasks.edit'],
  column: ['tasks.change_status', 'tasks.edit']
};

export const bulkUpdateTasks = async (req: Request, res: Response) => {
  try {
    const updates = req.body?.updates;
    if (!updates || typeof updates !== 'object' || Array.isArray(updates)) {
      return res.status(400).json({ message: 'updates must be an object' });
    }
    const fields = Object.keys(updates);
    const unknown = fields.filter(field => !BULK_UPDATE_FIELDS[field]);
    if (fields.length === 0 || unknown.length > 0) {
      return res.status(400).json({ message: `Updatable fields: ${Object.keys(BULK_UPDATE_FIELDS).join(', ')}` });
    }
    for (const field of fields) {
      if (!(await hasAnyPermission(req.user, BULK_UPDATE_FIELDS[field]))) {
        return res.status(403).json({ message: 'Insufficient permissions', required: BULK_UPDATE_FIELDS[field] });
      }
    }

    const access = await resolveBulkTaskAccess(req.user, req.body?.taskIds);
    if ('status' in access) return res.status(access.status).json({ message: access.message });
    const taskIds = access.ids;
    
    await Task.updateMany({ _id: { $in: taskIds } }, { $set: updates }, { runValidators: true });
    const tasks = await Task.find({ _id: { $in: taskIds } }).populate('project assignedTo assignedBy');
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, tasks, 'tasks:bulk:updated', tasks);
    res.json(tasks);
  } catch (error) {
    res.status(400).json({ message: 'Error bulk updating tasks', error });
  }
};

export const addWatcher = async (req: Request, res: Response) => {
  try {
    const watchers = await taskService.addWatcher(req.params.id, req.body?.userId);
    return ok(res, watchers);
  } catch (error) {
    return fail(res, error, 'Error adding watcher');
  }
};

export const removeWatcher = async (req: Request, res: Response) => {
  try {
    const watchers = await taskService.removeWatcher(req.params.id, req.body?.userId);
    return ok(res, watchers);
  } catch (error) {
    return fail(res, error, 'Error removing watcher');
  }
};

export const getTaskTemplates = async (req: Request, res: Response) => {
  try {
    const templates = await Task.find({ isTemplate: true });
    res.json(templates);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching templates', error });
  }
};

export const createFromTemplate = async (req: Request, res: Response) => {
  try {
    const template = await Task.findById(req.params.id);
    if (!template || !template.isTemplate) return res.status(404).json({ message: 'Template not found' });
    
    const { _id, createdAt, updatedAt, isTemplate, templateName, ...taskData } = template.toObject();
    const task = new Task({ ...taskData, ...req.body });
    await task.save();
    await task.populate('project assignedTo assignedBy');
    res.status(201).json(task);
  } catch (error) {
    res.status(400).json({ message: 'Error creating from template', error });
  }
};

export const saveAsTemplate = async (req: Request, res: Response) => {
  try {
    const { templateName } = req.body;
    if (!templateName?.trim()) return res.status(400).json({ message: 'Template name required' });
    
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    
    const { _id, createdAt, updatedAt, timeEntries, comments, actualHours, ...templateData } = task.toObject();
    const template = new Task({ ...templateData, isTemplate: true, templateName: templateName.trim() });
    await template.save();
    
    res.status(201).json({ success: true, template });
  } catch (error) {
    res.status(400).json({ message: 'Error saving template', error });
  }
};

export const updateTemplate = async (req: Request, res: Response) => {
  try {
    const template = await Task.findById(req.params.id);
    if (!template || !template.isTemplate) return res.status(404).json({ message: 'Template not found' });
    
    Object.assign(template, req.body);
    template.isTemplate = true;
    await template.save();
    
    res.json({ success: true, template });
  } catch (error) {
    res.status(400).json({ message: 'Error updating template', error });
  }
};

export const deleteTemplate = async (req: Request, res: Response) => {
  try {
    const template = await Task.findById(req.params.id);
    if (!template || !template.isTemplate) return res.status(404).json({ message: 'Template not found' });
    
    await Task.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Template deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting template', error });
  }
};

export const startTimeTracking = async (req: Request, res: Response) => {
  try {
    const entry = await taskService.startTimer(req.params.id, actorOf(req), req.body?.description);
    return ok(res, entry);
  } catch (error) {
    return fail(res, error, 'Error starting time tracking');
  }
};

export const stopTimeTracking = async (req: Request, res: Response) => {
  try {
    const result = await taskService.stopTimer(req.params.id, actorOf(req));
    return ok(res, result);
  } catch (error) {
    return fail(res, error, 'Error stopping time tracking');
  }
};

export const addAttachment = async (req: Request, res: Response) => {
  try {
    const file = req.file;
    // The uploader is the authenticated user, never a client-supplied id.
    const uploadedBy = req.user!._id;
    
    if (!file) return res.status(400).json({ message: 'No file uploaded' });
    
    const task = await Task.findById(req.params.id);
    if (!task) {
      // Clean up uploaded file if task not found
      const fs = await import('fs');
      const path = await import('path');
      const filePath = path.join(__dirname, '../../uploads', file.filename);
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      return res.status(404).json({ message: 'Task not found' });
    }
    
    const attachment = {
      filename: file.filename,
      originalName: file.originalname,
      mimetype: file.mimetype,
      size: file.size,
      url: `/uploads/${file.filename}`,
      uploadedBy,
      uploadedAt: new Date()
    };
    
    task.attachments.push(attachment);
    await task.save();
    
    const { io } = await import('../server');
    const addedAttachment = task.attachments[task.attachments.length - 1] as any;
    await emitToTaskAudience(io, task, 'task:attachment:added', { taskId: task._id, attachment: addedAttachment });
    
    const responseAttachment = task.attachments[task.attachments.length - 1] as any;
    res.json({ success: true, attachment: responseAttachment });
  } catch (error) {
    logger.error('Error adding attachment', { message: error?.message });
    // Clean up file on error
    if (req.file) {
      try {
        const fs = await import('fs');
        const path = await import('path');
        const filePath = path.join(__dirname, '../../uploads', req.file.filename);
        if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
      } catch (cleanupError) {
        logger.error('Error cleaning up file', { message: (cleanupError as any)?.message });
      }
    }
    res.status(500).json({ message: 'Error adding attachment', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

// A MIME type safe to echo in a header; anything else is sent as a generic binary.
const MIME_PATTERN = /^[\w.+-]+\/[\w.+-]+$/;

/**
 * Sends a task attachment from the private uploads root as a download. The route checks task
 * access. Attachments hold the stored filename and an "/uploads/<name>" url; both are resolved
 * under UPLOADS_DIR only, so a stored value cannot reach outside it.
 */
export const downloadAttachment = async (req: Request, res: Response) => {
  try {
    const task = await Task.findById(req.params.id).select('attachments').lean();
    if (!task) return res.status(404).json({ success: false, message: 'Task not found' });

    const attachment: any = (task.attachments || []).find(
      (a: any) => a._id?.toString() === req.params.attachmentId
    );
    if (!attachment) return res.status(404).json({ success: false, message: 'Attachment not found' });

    const pathModule = await import('path');
    const fs = await import('fs');
    const candidates = [
      typeof attachment.filename === 'string' && attachment.filename
        ? resolveUploadUrl(`/uploads/${pathModule.basename(attachment.filename)}`, UPLOADS_DIR)
        : null,
      resolveUploadUrl(attachment.url, UPLOADS_DIR)
    ];
    const filePath = candidates.find((c): c is string => !!c && fs.existsSync(c));
    if (!filePath) return res.status(404).json({ success: false, message: 'File not found' });

    res.attachment(attachment.originalName || pathModule.basename(filePath));
    res.setHeader('Content-Type', MIME_PATTERN.test(attachment.mimetype || '') ? attachment.mimetype : 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(filePath, err => {
      if (err && !res.headersSent) {
        logger.error('Error sending task attachment', { taskId: req.params.id, message: err.message });
        res.status(500).json({ success: false, message: 'Error downloading attachment' });
      }
    });
  } catch (error) {
    logger.error('Error downloading attachment', { message: (error as any)?.message });
    res.status(500).json({ success: false, message: 'Error downloading attachment' });
  }
};

export const removeAttachment = async (req: Request, res: Response) => {
  try {
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    
    const attachmentIndex = task.attachments.findIndex(a => 
      (a as any)._id?.toString() === req.params.attachmentId);
    if (attachmentIndex === -1) return res.status(404).json({ message: 'Attachment not found' });
    
    const attachment = task.attachments[attachmentIndex];
    task.attachments = task.attachments.filter((_, index) => index !== attachmentIndex);
    await task.save();
    
    // Delete file from disk
    try {
      const fs = await import('fs');
      const path = await import('path');
      const filePath = path.join(UPLOADS_DIR, path.basename(attachment.filename));
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch (fileError) {
      logger.error('Error deleting file', { message: (fileError as any)?.message });
      // Continue even if file deletion fails
    }
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, task, 'task:attachment:removed', { taskId: task._id, attachmentId: req.params.attachmentId });
    
    res.json({ success: true, message: 'Attachment removed successfully' });
  } catch (error) {
    logger.error('Error removing attachment', { message: error?.message });
    res.status(500).json({ message: 'Error removing attachment', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const addTag = async (req: Request, res: Response) => {
  try {
    const tag = await taskService.addTag(req.params.id, {
      name: req.body?.name,
      color: req.body?.color
    });
    return ok(res, tag, 201);
  } catch (error) {
    return fail(res, error, 'Error adding tag');
  }
};

export const removeTag = async (req: Request, res: Response) => {
  try {
    const tags = await taskService.removeTag(req.params.id, req.body?.name);
    return ok(res, tags);
  } catch (error) {
    return fail(res, error, 'Error removing tag');
  }
};

export const addCustomField = async (req: Request, res: Response) => {
  try {
    const { fieldName, fieldType, value, options } = req.body;
    
    if (!fieldName?.trim() || !fieldType) {
      return res.status(400).json({ message: 'Field name and type are required' });
    }
    
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    
    const existingField = task.customFields.find(f => f.fieldName === fieldName);
    if (existingField) {
      return res.status(400).json({ message: 'Custom field with this name already exists' });
    }
    
    const customField: any = { fieldName, fieldType, value };
    if (fieldType === 'select' || fieldType === 'multiselect') {
      customField.options = options || [];
    }
    
    task.customFields.push(customField);
    await task.save();
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, task, 'task:customField:added', { taskId: task._id, field: task.customFields[task.customFields.length - 1] });
    
    res.json({ success: true, field: task.customFields[task.customFields.length - 1] });
  } catch (error) {
    logger.error('Error adding custom field', { message: error?.message });
    res.status(500).json({ message: 'Error adding custom field', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const removeCustomField = async (req: Request, res: Response) => {
  try {
    const { fieldName } = req.params;
    
    if (!fieldName) return res.status(400).json({ message: 'Field name is required' });
    
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    
    const initialLength = task.customFields.length;
    task.customFields = task.customFields.filter(f => f.fieldName !== fieldName);
    
    if (task.customFields.length === initialLength) {
      return res.status(404).json({ message: 'Custom field not found' });
    }
    
    await task.save();
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, task, 'task:customField:removed', { taskId: task._id, fieldName });
    
    res.json({ success: true, message: 'Custom field removed successfully' });
  } catch (error) {
    logger.error('Error removing custom field', { message: error?.message });
    res.status(500).json({ message: 'Error removing custom field', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

export const updateCustomField = async (req: Request, res: Response) => {
  try {
    const { fieldName } = req.params;
    const { value } = req.body;
    
    if (!fieldName) return res.status(400).json({ message: 'Field name is required' });
    
    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: 'Task not found' });
    
    const field = task.customFields.find(f => f.fieldName === fieldName);
    if (!field) return res.status(404).json({ message: 'Custom field not found' });
    
    field.value = value;
    await task.save();
    
    const { io } = await import('../server');
    await emitToTaskAudience(io, task, 'task:customField:updated', { taskId: task._id, fieldName, value });
    
    res.json({ success: true, field });
  } catch (error) {
    logger.error('Error updating custom field', { message: error?.message });
    res.status(500).json({ message: 'Error updating custom field', error: error instanceof Error ? error.message : 'Unknown error' });
  }
};

// A task inherits its access from its project, so the request goes to that
// project's owner and managers. It grants nothing on its own.
export const requestTaskAccess = async (req: Request, res: Response) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: 'Authentication required' });
    }

    const parsed = parseAccessRequestBody(req.body);
    if ('error' in parsed) {
      return res.status(400).json({ success: false, message: parsed.error });
    }

    const task = await Task.findById(req.params.id).select('title project').lean();
    if (!task?.project) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }

    const projectId = task.project.toString();
    const project = await Project.findById(projectId).select('name owner managers').lean();
    if (!project) {
      return res.status(404).json({ success: false, message: 'Task not found' });
    }

    const denial = await resolveProjectAccess(user, projectId);
    if (!denial) {
      return res.status(400).json({ success: false, message: 'You already have access to this task' });
    }

    const notified = await NotificationEmitter.projectAccessRequested({
      project: project as any,
      requesterId: user._id.toString(),
      requesterName: user.name || user.email,
      itemType: 'task',
      itemName: task.title,
      reason: parsed.reason,
      urgency: parsed.urgency
    });

    if (!notified) {
      return res.status(409).json({
        success: false,
        message: "This task's project has no owner or manager who can grant access"
      });
    }

    logger.info('Task access requested', {
      taskId: req.params.id,
      projectId,
      requestedBy: user._id.toString(),
      notified
    });

    return res.json({
      success: true,
      message: `Request sent to ${notified} ${notified === 1 ? 'person' : 'people'} who can grant access`
    });
  } catch (error) {
    logger.error('Error requesting task access', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error sending access request' });
  }
};
