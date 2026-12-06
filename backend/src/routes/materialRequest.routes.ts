import { Router } from 'express';
import {
  createMaterialRequest,
  decideMaterialRequest,
  getMaterialRequestsForReview,
  getMyMaterialRequests
} from '../controllers/materialRequestController';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.use(protect);

// Raise a material / equipment request
router.post('/', createMaterialRequest);
// Caller's own requests, newest first
router.get('/mine', getMyMaterialRequests);
// Team (leaders) or all (management) requests by ?status=pending|approved|rejected|fulfilled
router.get('/', getMaterialRequestsForReview);
// Management: approve / reject a pending request or mark an approved one fulfilled
router.put('/:id/decision', decideMaterialRequest);

export default router;
