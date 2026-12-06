import { Router } from 'express';
import {
  getIncidentPhoto,
  getIncidentsForReview,
  getMyIncidents,
  reportIncident,
  updateIncidentStatus,
  uploadMyIncidentPhoto
} from '../controllers/incidentController';
import { protect } from '../middleware/auth.middleware';
import { receiveFile, uploadLimiter } from '../modules/quality/shared/uploads';

const router = Router();

router.use(protect);

// Report a safety hazard or incident (escalated to the reporter's leader and management)
router.post('/', reportIncident);
// Caller's own reports, newest first
router.get('/mine', getMyIncidents);
// Reports from the reviewer's team by ?status=active|resolved|open|acknowledged|investigating|closed
router.get('/', getIncidentsForReview);
// Leader or management: acknowledge or resolve
router.put('/:id/status', updateIncidentStatus);
// Reporter attaches a photo (multipart field 'file', JPEG/PNG/WebP up to 10 MB, at most 3) with an optional Idempotency-Key
router.post('/:id/photos', uploadLimiter, receiveFile, uploadMyIncidentPhoto);
// A photo of the caller's own report, or of a report from someone in their review scope
router.get('/:id/photos/:photoId', getIncidentPhoto);

export default router;
