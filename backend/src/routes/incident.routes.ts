import { Router } from 'express';
import {
  getIncidentsForReview,
  getMyIncidents,
  reportIncident,
  updateIncidentStatus
} from '../controllers/incidentController';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.use(protect);

// Report a safety hazard or incident (escalated to the reporter's leader and management)
router.post('/', reportIncident);
// Caller's own reports, newest first
router.get('/mine', getMyIncidents);
// Reports from the reviewer's team by ?status=active|open|acknowledged|resolved
router.get('/', getIncidentsForReview);
// Leader or management: acknowledge or resolve
router.put('/:id/status', updateIncidentStatus);

export default router;
