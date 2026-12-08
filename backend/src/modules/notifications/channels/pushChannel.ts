import { getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import DeviceToken from '../DeviceToken';
import { logger } from '../../../utils/logger';
import { ChannelOutcome, NOT_CONFIGURED, OutgoingMessage, Recipient, SENT, failed, skipped } from '../notificationTypes';
import { clip } from './providerError';

// FCM needs a service-account credential on top of the project id that phone sign-in uses;
// firebase-admin reads it through Application Default Credentials.
export const pushConfigured = (): boolean =>
  Boolean(process.env.FIREBASE_PROJECT_ID && process.env.GOOGLE_APPLICATION_CREDENTIALS);

// The same default app phone sign-in uses (authController); created here only if sign-in has not run yet.
const firebaseApp = () => getApps()[0] ?? initializeApp({ projectId: process.env.FIREBASE_PROJECT_ID });

// FCM's answer for a token that no longer reaches a device.
const isStaleToken = (code?: string): boolean =>
  !!code && (code.endsWith('registration-token-not-registered') || code.endsWith('invalid-registration-token'));

export const sendPush = async (recipient: Recipient, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  if (!pushConfigured()) return skipped(NOT_CONFIGURED);

  const devices = await DeviceToken.find({ user: recipient.id }).select('token').lean();
  if (devices.length === 0) return skipped('no registered devices');
  const tokens = devices.map(device => device.token);

  try {
    const response = await getMessaging(firebaseApp()).sendEachForMulticast({
      tokens,
      notification: { title: clip(msg.title, 100), body: clip(msg.message, 500) },
      data: { category: msg.category, priority: msg.priority, ...(msg.link ? { link: msg.link } : {}) },
      android: { priority: msg.priority === 'high' || msg.priority === 'urgent' ? 'high' : 'normal' }
    });

    const stale = tokens.filter((_, i) => isStaleToken(response.responses[i]?.error?.code));
    if (stale.length > 0) {
      await DeviceToken.deleteMany({ token: { $in: stale } });
      logger.info('Removed device tokens FCM reported invalid', { userId: recipient.id, count: stale.length });
    }

    if (response.successCount > 0) return SENT;
    if (stale.length === tokens.length) return failed('every registered device was stale and has been removed');
    const firstError = response.responses.find(r => r.error)?.error;
    return failed(`FCM: ${firstError?.code || firstError?.message || 'send failed'}`);
  } catch (error: any) {
    return failed(`FCM: ${error?.code || error?.message || 'send failed'}`.slice(0, 300));
  }
};
