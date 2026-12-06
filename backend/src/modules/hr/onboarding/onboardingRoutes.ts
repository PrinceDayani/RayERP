import express from 'express';
import { onboardUser, getOnboardingData, getUserWithProjects } from './onboardingController';
import { authenticateToken } from '../../../middleware/auth.middleware';
import { requirePermission } from '../../../middleware/rbac.middleware';

const router = express.Router();

router.use(authenticateToken);
// Create a user account with a role and initial project access
router.post('/create', requirePermission('users.create'), onboardUser);
// Roles and open projects for the onboarding form
router.get('/data', requirePermission('users.create'), getOnboardingData);
// A user with their project access
router.get('/user/:userId', requirePermission('users.view'), getUserWithProjects);

export default router;