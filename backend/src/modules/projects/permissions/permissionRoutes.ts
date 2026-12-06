import { Router } from 'express';
import {
  getProjectPermissions,
  setProjectPermissions,
  removeProjectPermissions,
  getUserProjectPermissions
} from './permissionController';
import { validateObjectId, validateRequiredFields } from '../../../middleware/validation.middleware';
import { checkProjectAccess } from '../../../middleware/projectAccess.middleware';
import { requireProjectPermission } from '../../../middleware/projectPermission.middleware';

const router = Router({ mergeParams: true });

router.get('/', validateObjectId('id'), checkProjectAccess, getProjectPermissions);
router.post('/',
  validateObjectId('id'),
  requireProjectPermission('projects.manage_team', true),
  validateRequiredFields(['userId', 'permissions']),
  setProjectPermissions
);
router.get('/:userId',
  validateObjectId('id'),
  validateObjectId('userId'),
  checkProjectAccess,
  getUserProjectPermissions
);
router.delete('/:userId',
  validateObjectId('id'),
  validateObjectId('userId'),
  requireProjectPermission('projects.manage_team', true),
  removeProjectPermissions
);

export default router;
