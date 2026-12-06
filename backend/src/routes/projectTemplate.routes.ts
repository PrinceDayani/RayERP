//path: backend/src/routes/projectTemplate.routes.ts

import express from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import { requirePermission } from '../middleware/rbac.middleware';
import * as controller from '../controllers/projectTemplateController';

const router = express.Router();

router.get('/', authenticateToken, requirePermission('projects.view'), controller.getTemplates);
router.post('/', authenticateToken, requirePermission('projects.create'), controller.createTemplate);
// Creates a project (and its tasks) from a template
router.post('/:templateId/create-project', authenticateToken, requirePermission('projects.create'), controller.createProjectFromTemplate);

export default router;
