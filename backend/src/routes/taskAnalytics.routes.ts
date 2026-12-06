//path: backend/src/routes/taskAnalytics.routes.ts

import { Router } from 'express';
import { authenticateToken } from '../middleware/auth.middleware';
import {
  getBurndownChart,
  getVelocityMetrics,
  getTeamPerformance
} from '../controllers/taskAnalyticsController';

// Mounted at /tasks after task.routes.ts, which serves every other task path. Only the
// analytics endpoints task.routes.ts does not declare live here.
const router = Router();

router.use(authenticateToken);

router.get('/analytics/burndown', getBurndownChart);
router.get('/analytics/velocity', getVelocityMetrics);
router.get('/analytics/team-performance', getTeamPerformance);

export default router;
