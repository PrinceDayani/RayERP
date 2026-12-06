import express from 'express';
import { protect } from '../middleware/auth.middleware';
import { profileUpdateRateLimiter, uploadRateLimiter, deleteRateLimiter } from '../middleware/rateLimiter.middleware';
import { uploadAvatarImage } from '../middleware/upload.middleware';
import { 
  getProfile, 
  updateProfile, 
  uploadAvatar, 
  deleteAvatar 
} from '../controllers/profileController';

const router = express.Router();

// All routes require authentication
router.use(protect);

// Profile routes
router.get('/', getProfile);
router.put('/', profileUpdateRateLimiter, updateProfile);

// Avatar routes
router.post('/avatar', uploadRateLimiter, uploadAvatarImage('avatar'), uploadAvatar);
router.delete('/avatar', deleteRateLimiter, deleteAvatar);

export default router;
