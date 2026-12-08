import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { protect, requirePermission } from '../../middleware/auth.middleware';
import { validateCsrfToken } from '../../middleware/csrf.middleware';
import { profileUpdateRateLimiter } from '../../middleware/rateLimiter.middleware';
import {
  getPreferences,
  registerDevice,
  testChannel,
  unregisterDevice,
  updatePreferences
} from './notificationDeliveryController';

// Each test can send a paid SMS and WhatsApp message.
const testChannelLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many channel tests. Try again in 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false
});

const router = Router();

router.use(protect);

// The signed-in user's channel switches per category (self-service: acts only on req.user).
router.get('/preferences', getPreferences);
router.put('/preferences', profileUpdateRateLimiter, validateCsrfToken, updatePreferences);

// Register or remove this device's push token for the signed-in user (self-service).
router.post('/devices', validateCsrfToken, registerDevice);
router.delete('/devices', validateCsrfToken, unregisterDevice);

// Send a test on one channel, or all, to the caller to verify provider setup.
router.post('/test-channel', requirePermission('notifications.manage'), testChannelLimiter, validateCsrfToken, testChannel);

export default router;
