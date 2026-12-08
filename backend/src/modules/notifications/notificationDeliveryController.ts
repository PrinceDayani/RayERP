import { Request, Response } from 'express';
import NotificationPreference, { INotificationPreference } from './NotificationPreference';
import DeviceToken, { DEVICE_PLATFORMS, DevicePlatform } from './DeviceToken';
import { channelAvailability, resolveSwitches, sendTestMessage } from './deliveryService';
import { DELIVERY_CHANNELS, DeliveryChannel, NOTIFICATION_CATEGORIES, NotificationCategory, OPTIONAL_CHANNELS, OptionalChannel } from './notificationTypes';
import { getCompanyName } from '../organization/profile/profileService';
import { logger } from '../../utils/logger';

// Oldest registrations beyond this are dropped when a user registers another device.
const MAX_DEVICES_PER_USER = 20;
// FCM registration tokens are opaque strings of about 150-300 characters.
const TOKEN_PATTERN = /^[A-Za-z0-9_:\-.]{20,4096}$/;

const preferenceView = (pref: Pick<INotificationPreference, 'categories'> | null, req: Request, devices: number) => ({
  categories: Object.fromEntries(
    NOTIFICATION_CATEGORIES.map(category => [category, { inApp: true, ...resolveSwitches(pref, category) }])
  ),
  available: channelAvailability(),
  contact: { email: Boolean(req.user.email), phone: Boolean(req.user.phone) },
  devices
});

// Current user's channel switches per category, with defaults filled in.
export const getPreferences = async (req: Request, res: Response) => {
  try {
    const [pref, devices] = await Promise.all([
      NotificationPreference.findOne({ user: req.user._id }).select('categories').lean(),
      DeviceToken.countDocuments({ user: req.user._id })
    ]);
    res.json({ success: true, data: preferenceView(pref as any, req, devices) });
  } catch (error: any) {
    logger.error('Get notification preferences error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error fetching notification preferences' });
  }
};

const readPreferenceUpdate = (body: any): { set?: Record<string, boolean>; error?: string } => {
  const categories = body?.categories;
  if (!categories || typeof categories !== 'object' || Array.isArray(categories)) {
    return { error: 'categories must be an object keyed by category' };
  }
  const set: Record<string, boolean> = {};
  for (const [category, switches] of Object.entries(categories)) {
    if (!NOTIFICATION_CATEGORIES.includes(category as NotificationCategory)) return { error: `Unknown category "${category}"` };
    if (!switches || typeof switches !== 'object' || Array.isArray(switches)) return { error: `${category} must be an object of channel switches` };
    for (const [channel, value] of Object.entries(switches as Record<string, unknown>)) {
      if (channel === 'inApp') {
        if (value !== true) return { error: 'In-app notifications cannot be turned off' };
        continue;
      }
      if (!OPTIONAL_CHANNELS.includes(channel as OptionalChannel)) return { error: `Unknown channel "${channel}"` };
      if (typeof value !== 'boolean') return { error: `${category}.${channel} must be true or false` };
      set[`categories.${category}.${channel}`] = value;
    }
  }
  if (Object.keys(set).length === 0) return { error: 'No preference changes given' };
  return { set };
};

// Changes some of the current user's channel switches; unspecified ones keep their value.
export const updatePreferences = async (req: Request, res: Response) => {
  try {
    const { set, error } = readPreferenceUpdate(req.body);
    if (error) return res.status(400).json({ success: false, message: error });

    const [pref, devices] = await Promise.all([
      NotificationPreference.findOneAndUpdate(
        { user: req.user._id },
        { $set: set },
        { upsert: true, new: true, runValidators: true }
      ).select('categories').lean(),
      DeviceToken.countDocuments({ user: req.user._id })
    ]);
    logger.info('Notification preferences updated', { userId: req.user._id.toString(), changes: Object.keys(set!).length });
    res.json({ success: true, data: preferenceView(pref as any, req, devices) });
  } catch (error: any) {
    logger.error('Update notification preferences error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error saving notification preferences' });
  }
};

// Registers (or refreshes) this device's FCM token for the current user.
export const registerDevice = async (req: Request, res: Response) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const platform = req.body?.platform as DevicePlatform;
    if (!TOKEN_PATTERN.test(token)) return res.status(400).json({ success: false, message: 'token is not a valid push token' });
    if (!DEVICE_PLATFORMS.includes(platform)) {
      return res.status(400).json({ success: false, message: `platform must be one of ${DEVICE_PLATFORMS.join(', ')}` });
    }

    await DeviceToken.findOneAndUpdate(
      { token },
      { $set: { user: req.user._id, platform, lastSeenAt: new Date() } },
      { upsert: true }
    );

    const surplus = await DeviceToken.find({ user: req.user._id })
      .sort({ lastSeenAt: -1 })
      .skip(MAX_DEVICES_PER_USER)
      .select('_id')
      .lean();
    if (surplus.length > 0) await DeviceToken.deleteMany({ _id: { $in: surplus.map(d => d._id) } });

    logger.info('Push device registered', { userId: req.user._id.toString(), platform });
    res.status(201).json({ success: true, message: 'Device registered' });
  } catch (error: any) {
    logger.error('Register push device error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error registering device' });
  }
};

// Removes one of the current user's FCM tokens (sign-out on that device).
export const unregisterDevice = async (req: Request, res: Response) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!TOKEN_PATTERN.test(token)) return res.status(400).json({ success: false, message: 'token is not a valid push token' });
    const { deletedCount } = await DeviceToken.deleteOne({ token, user: req.user._id });
    if (!deletedCount) return res.status(404).json({ success: false, message: 'Device not registered' });
    logger.info('Push device unregistered', { userId: req.user._id.toString() });
    res.json({ success: true, message: 'Device unregistered' });
  } catch (error: any) {
    logger.error('Unregister push device error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error unregistering device' });
  }
};

// Sends a test on one channel (or all) to the caller, ignoring their preferences.
export const testChannel = async (req: Request, res: Response) => {
  try {
    const wanted = req.body?.channel;
    const channels: DeliveryChannel[] =
      wanted === undefined || wanted === 'all' ? [...DELIVERY_CHANNELS] : DELIVERY_CHANNELS.includes(wanted) ? [wanted] : [];
    if (channels.length === 0) {
      return res.status(400).json({ success: false, message: `channel must be "all" or one of ${DELIVERY_CHANNELS.join(', ')}` });
    }

    const company = await getCompanyName();
    const userId = req.user._id.toString();
    const results = Object.fromEntries(
      await Promise.all(channels.map(async channel => [channel, await sendTestMessage(userId, channel, company)] as const))
    );
    logger.info('Notification channel test run', {
      userId,
      results: Object.fromEntries(Object.entries(results).map(([channel, outcome]) => [channel, outcome.status]))
    });
    res.json({ success: true, data: results });
  } catch (error: any) {
    logger.error('Notification channel test error', { message: error?.message });
    res.status(500).json({ success: false, message: 'Error running channel test' });
  }
};
