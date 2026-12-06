import { Router } from 'express';
import mongoose from 'mongoose';
import { protect as authenticate } from '../../../middleware/auth.middleware';
import { requirePermission } from '../../../middleware/rbac.middleware';
import {
    getEmployeeCareer,
    addCareerEvent,
    updateCareerEvent,
    deleteCareerEvent,
    getEventsByType,
    getRecentEvents,
    getCareerStats
} from './careerController';

const router = Router();

// All routes require authentication
router.use(authenticate);

for (const param of ['employeeId', 'eventId']) {
    router.param(param, (_req, res, next, value) => {
        if (!mongoose.Types.ObjectId.isValid(value)) {
            return res.status(400).json({ success: false, message: 'Invalid ID format' });
        }
        next();
    });
}

// Career history routes: read with employees.view, change with employees.edit
router.get('/:employeeId', requirePermission('employees.view'), getEmployeeCareer);
router.get('/:employeeId/stats', requirePermission('employees.view'), getCareerStats);
router.get('/:employeeId/recent', requirePermission('employees.view'), getRecentEvents);
router.get('/:employeeId/type/:type', requirePermission('employees.view'), getEventsByType);
router.post('/:employeeId/events', requirePermission('employees.edit'), addCareerEvent);
router.put('/:employeeId/events/:eventId', requirePermission('employees.edit'), updateCareerEvent);
router.delete('/:employeeId/events/:eventId', requirePermission('employees.edit'), deleteCareerEvent);

export default router;
