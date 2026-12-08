import { Router } from 'express';
import { registerPushToken, removePushToken } from '../controllers/pushController';
import { protect } from '../middleware/auth.middleware';

const router = Router();

router.use(protect);

// Register this phone's FCM token { token, platform } for the caller (taken from any other user)
router.post('/token', registerPushToken);
// Stop push notifications to this phone { token }
router.delete('/token', removePushToken);

export default router;
