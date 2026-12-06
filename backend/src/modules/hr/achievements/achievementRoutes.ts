import { Router } from 'express';
import mongoose from 'mongoose';
import { protect as authenticate } from '../../../middleware/auth.middleware';
import { requirePermission } from '../../../middleware/rbac.middleware';
import {
    getEmployeeAchievements,
    getAchievement,
    createAchievement,
    updateAchievement,
    deleteAchievement,
    verifyAchievement,
    unverifyAchievement,
    getExpiringCertifications,
    getAchievementsByCategory,
    getAchievementStats
} from './achievementController';

const router = Router();

// All routes require authentication
router.use(authenticate);

for (const param of ['employeeId', 'id']) {
    router.param(param, (_req, res, next, value) => {
        if (!mongoose.Types.ObjectId.isValid(value)) {
            return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        next();
    });
}

// Employee achievements routes: read with employees.view, change with employees.edit
router.get('/employee/:employeeId', requirePermission('employees.view'), getEmployeeAchievements);
router.get('/employee/:employeeId/stats', requirePermission('employees.view'), getAchievementStats);
router.get('/employee/:employeeId/expiring', requirePermission('employees.view'), getExpiringCertifications);
router.get('/employee/:employeeId/by-category', requirePermission('employees.view'), getAchievementsByCategory);
router.post('/employee/:employeeId', requirePermission('employees.edit'), createAchievement);

// Single achievement routes
router.get('/:id', requirePermission('employees.view'), getAchievement);
router.put('/:id', requirePermission('employees.edit'), updateAchievement);
router.delete('/:id', requirePermission('employees.edit'), deleteAchievement);
router.post('/:id/verify', requirePermission('employees.edit'), verifyAchievement);
router.post('/:id/unverify', requirePermission('employees.edit'), unverifyAchievement);

export default router;
