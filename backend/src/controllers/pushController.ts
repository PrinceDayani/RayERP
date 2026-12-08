import { Request, Response } from 'express';
import User from '../models/User';
import { logger } from '../utils/logger';

const MAX_TOKENS_PER_USER = 5;
const PLATFORMS = ['android', 'ios', 'web'];

const tokenOf = (body: any): string | null => {
  const token = body?.token;
  return typeof token === 'string' && token.length >= 20 && token.length <= 4096 ? token : null;
};

const INVALID_TOKEN = { success: false, message: 'token must be a string of 20 to 4096 characters' };

// Registers this phone's FCM token for the caller. A phone holds one account, so the token is taken
// away from anyone else who registered it; the caller keeps their newest five.
export const registerPushToken = async (req: Request, res: Response) => {
  const token = tokenOf(req.body);
  if (!token) return res.status(400).json(INVALID_TOKEN);
  const platform = req.body.platform;
  if (typeof platform !== 'string' || !PLATFORMS.includes(platform)) {
    return res.status(400).json({ success: false, message: `platform must be one of ${PLATFORMS.join(', ')}` });
  }

  try {
    await User.updateMany({ 'pushTokens.token': token }, { $pull: { pushTokens: { token } } });
    await User.updateOne(
      { _id: req.user._id },
      {
        $push: {
          pushTokens: {
            $each: [{ token, platform, updatedAt: new Date() }],
            $sort: { updatedAt: -1 },
            $slice: MAX_TOKENS_PER_USER
          }
        }
      }
    );
    res.json({ success: true, message: 'Push notifications registered' });
  } catch (error: any) {
    logger.error('Push token could not be registered', { userId: String(req.user._id), message: error?.message });
    res.status(500).json({ success: false, message: 'Push notifications could not be registered' });
  }
};

// Stops push notifications to this phone for the caller.
export const removePushToken = async (req: Request, res: Response) => {
  const token = tokenOf(req.body);
  if (!token) return res.status(400).json(INVALID_TOKEN);

  try {
    await User.updateOne({ _id: req.user._id }, { $pull: { pushTokens: { token } } });
    res.json({ success: true, message: 'Push notifications removed' });
  } catch (error: any) {
    logger.error('Push token could not be removed', { userId: String(req.user._id), message: error?.message });
    res.status(500).json({ success: false, message: 'Push notifications could not be removed' });
  }
};
