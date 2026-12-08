import { App, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getMessaging } from 'firebase-admin/messaging';
import User from '../models/User';
import { logger } from './logger';

// Named so it never becomes the default app that phone sign-in uses (authController).
const APP_NAME = 'push';
// The Ray Site app's alerts channel (ReminderService._alertsChannel); the ids must match.
const ANDROID_CHANNEL_ID = 'ray_alerts';
// Tokens FCM will never deliver to again; they are removed from the user.
const DEAD_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument'
]);

export interface PushNotice {
  title: string;
  message: string;
  priority?: string;
  actionUrl?: string;
  metadata?: any;
  notificationId?: string;
}

// undefined until first use; null while push is off.
let app: App | null | undefined;

const pushApp = (): App | null => {
  if (app !== undefined) return app;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return (app = null);
  try {
    app = getApps().find(existing => existing.name === APP_NAME) ?? initializeApp({ credential: cert(JSON.parse(raw)) }, APP_NAME);
  } catch (error: any) {
    // A JSON parse message can quote the key itself, so only its kind is logged.
    const reason = error instanceof SyntaxError ? 'not valid JSON' : error?.message;
    logger.error('FIREBASE_SERVICE_ACCOUNT is not a usable service-account key: push notifications are off', { reason });
    app = null;
  }
  return app;
};

/** True when FIREBASE_SERVICE_ACCOUNT holds a usable key. */
export const pushEnabled = (): boolean => pushApp() !== null;

/** What happened to one push: off (not configured), no-devices, sent to at least one phone, or failed. */
export type PushOutcome = 'off' | 'no-devices' | 'sent' | 'failed';

/** One line at startup saying whether push notifications are on. */
export const logPushStatus = (): void => {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) {
    logger.info('Push notifications are off: FIREBASE_SERVICE_ACCOUNT is not set');
  } else if (pushApp()) {
    logger.info('Push notifications are on (Firebase Cloud Messaging)');
  }
};

const clip = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/** Sends the notification to every phone registered by the user. Never throws; tokens are never logged. */
export const sendPush = async (userId: string, notice: PushNotice): Promise<PushOutcome> => {
  const push = pushApp();
  if (!push) return 'off';
  try {
    const user = await User.findById(userId).select('+pushTokens').lean();
    const tokens = (user?.pushTokens ?? []).map(entry => entry.token);
    if (!tokens.length) return 'no-devices';

    const metadata = notice.metadata && typeof notice.metadata === 'object' ? notice.metadata : {};
    const data: Record<string, string> = {};
    // review and notificationId let a tap open the same screen, marked read, as a tap in the app's list.
    const fields = {
      kind: metadata.kind,
      id: metadata.id,
      link: metadata.link ?? notice.actionUrl,
      review: metadata.review === true ? 'true' : undefined,
      notificationId: notice.notificationId
    };
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined && value !== null && value !== '') data[key] = String(value);
    }

    const result = await getMessaging(push).sendEachForMulticast({
      tokens,
      notification: { title: clip(notice.title || '', 200), body: clip(notice.message || '', 1000) },
      data,
      android: {
        priority: notice.priority === 'urgent' || notice.priority === 'high' ? 'high' : 'normal',
        notification: { channelId: ANDROID_CHANNEL_ID }
      }
    });

    const dead = tokens.filter((_, i) => DEAD_TOKEN_CODES.has(result.responses[i].error?.code ?? ''));
    if (dead.length) {
      await User.updateOne({ _id: userId }, { $pull: { pushTokens: { token: { $in: dead } } } });
    }
    const otherFailures = result.failureCount - dead.length;
    if (otherFailures > 0) {
      const codes = [...new Set(result.responses.map(r => r.error?.code).filter(code => code && !DEAD_TOKEN_CODES.has(code)))];
      logger.warn('Push notification not delivered to some phones', { userId, failed: otherFailures, codes });
    }
    return result.successCount > 0 ? 'sent' : 'failed';
  } catch (error: any) {
    logger.error('Push notification could not be sent', { userId, code: error?.code, message: error?.message });
    return 'failed';
  }
};
