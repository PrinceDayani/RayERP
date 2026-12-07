import { Router } from 'express';
import {
  cancelMyMaterialRequest,
  createMaterialRequest,
  decideMaterialRequest,
  getMaterialRequestsForReview,
  getMyMaterialRequests,
  markMaterialRequestReceived
} from '../controllers/materialRequestController';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.use(protect);

// Raise a material / equipment request
router.post('/', createMaterialRequest);
// Caller's own requests, newest first
router.get('/mine', getMyMaterialRequests);
// Team (leaders) or all (management) requests by ?status=pending|approved|rejected|fulfilled|cancelled|received
router.get('/', getMaterialRequestsForReview);
// Management: approve / reject a pending request or mark an approved one fulfilled
router.put('/:id/decision', decideMaterialRequest);
// Requester: withdraw their own pending request
router.put('/:id/cancel', cancelMyMaterialRequest);
// Requester: confirm an approved or fulfilled request reached site
router.put('/:id/received', markMaterialRequestReceived);

export default router;
