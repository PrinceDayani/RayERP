import { Types } from 'mongoose';
import User from '../../models/User';
import NotificationPreference, { INotificationPreference } from './NotificationPreference';
import { logger } from '../../utils/logger';
import {
  ChannelOutcome,
  ChannelSwitches,
  DELIVERY_CHANNELS,
  DeliveryChannel,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_PRIORITIES,
  NOT_CONFIGURED,
  NotificationCategory,
  NotificationPriority,
  OPTIONAL_CHANNELS,
  OptionalChannel,
  OutgoingMessage,
  Recipient,
  defaultChannelSwitches,
  failed,
  skipped
} from './notificationTypes';
import { sendInApp } from './channels/inAppChannel';
import { emailConfigured, sendEmail } from './channels/emailChannel';
import { sendSms, smsConfigured } from './channels/smsChannel';
import { sendWhatsapp, whatsappConfigured } from './channels/whatsappChannel';
import { pushConfigured, sendPush } from './channels/pushChannel';

export interface NotifyInput {
  userIds: Array<string | Types.ObjectId>;
  title: string;
  message: string;
  /** In-app path, e.g. "/dashboard/compliance/<id>". Anything not starting with "/" is dropped. */
  link?: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  /** Restricts which channels are tried. In-app is always delivered. Preferences still apply. */
  channels?: DeliveryChannel[];
  /** Stored on the in-app notification only. */
  metadata?: Record<string, unknown>;
}

export type ChannelResults = Record<DeliveryChannel, ChannelOutcome>;

export interface NotifyResult {
  recipients: Array<{ userId: string; channels: ChannelResults }>;
  totals: Record<DeliveryChannel, { sent: number; skipped: number; failed: number }>;
}

const TITLE_MAX = 200;
const MESSAGE_MAX = 2000;
const LINK_MAX = 500;
// Users handled at once; each fans out to up to five channels.
const BATCH_SIZE = 10;

type Sender = (recipient: Recipient, msg: OutgoingMessage) => Promise<ChannelOutcome>;

const SENDERS: Record<OptionalChannel, Sender> = {
  email: sendEmail,
  sms: sendSms,
  whatsapp: sendWhatsapp,
  push: sendPush
};

/** Whether each external channel has its provider settings. No secret values are exposed. */
export const channelAvailability = (): Record<OptionalChannel, boolean> => ({
  email: emailConfigured(),
  sms: smsConfigured(),
  whatsapp: whatsappConfigured(),
  push: pushConfigured()
});

/** The user's switches for [category]: what they stored, defaults for the rest. */
export const resolveSwitches = (
  pref: Pick<INotificationPreference, 'categories'> | null | undefined,
  category: NotificationCategory
): ChannelSwitches => {
  const stored = pref?.categories?.[category] || {};
  const defaults = defaultChannelSwitches(category);
  return Object.fromEntries(
    OPTIONAL_CHANNELS.map(channel => [channel, typeof stored[channel] === 'boolean' ? stored[channel] : defaults[channel]])
  ) as ChannelSwitches;
};

const emptyTotals = (): NotifyResult['totals'] =>
  Object.fromEntries(DELIVERY_CHANNELS.map(channel => [channel, { sent: 0, skipped: 0, failed: 0 }])) as NotifyResult['totals'];

const allChannels = (outcome: ChannelOutcome): ChannelResults =>
  Object.fromEntries(DELIVERY_CHANNELS.map(channel => [channel, outcome])) as ChannelResults;

const readMessage = (input: NotifyInput): OutgoingMessage | string => {
  const title = String(input.title ?? '').trim().slice(0, TITLE_MAX);
  const message = String(input.message ?? '').trim().slice(0, MESSAGE_MAX);
  if (!title || !message) return 'title and message are required';
  if (!NOTIFICATION_CATEGORIES.includes(input.category)) return `unknown category "${input.category}"`;
  if (!NOTIFICATION_PRIORITIES.includes(input.priority)) return `unknown priority "${input.priority}"`;
  const link = typeof input.link === 'string' && /^\/(?!\/)/.test(input.link) ? input.link.slice(0, LINK_MAX) : undefined;
  return { title, message, link, category: input.category, priority: input.priority, metadata: input.metadata };
};

// A channel adapter that throws (a database error, say) becomes a failed outcome, never an exception.
const attempt = async (channel: DeliveryChannel, run: () => Promise<ChannelOutcome>): Promise<ChannelOutcome> => {
  try {
    return await run();
  } catch (error: any) {
    return failed(`${channel}: ${error?.message || 'unexpected error'}`.slice(0, 300));
  }
};

const deliverToUser = async (
  recipient: Recipient,
  switches: ChannelSwitches,
  msg: OutgoingMessage,
  requested: Set<DeliveryChannel>,
  available: Record<OptionalChannel, boolean>
): Promise<ChannelResults> => {
  const external = OPTIONAL_CHANNELS.map(async channel => {
    if (!requested.has(channel)) return [channel, skipped('not requested')] as const;
    if (!available[channel]) return [channel, skipped(NOT_CONFIGURED)] as const;
    if (!switches[channel]) return [channel, skipped('turned off in preferences')] as const;
    return [channel, await attempt(channel, () => SENDERS[channel](recipient, msg))] as const;
  });
  const [inApp, ...rest] = await Promise.all([attempt('inApp', () => sendInApp(recipient.id, msg)), ...external]);
  return { inApp, ...Object.fromEntries(rest) } as ChannelResults;
};

/**
 * Delivers one notification to each user: always in-app, then email, SMS, WhatsApp and push as
 * the user's preferences for [category] allow and as each provider is configured.
 *
 * Never throws. Every channel reports sent, skipped (with the reason) or failed (with the
 * reason); failures are logged without message bodies or phone numbers.
 */
export const notify = async (input: NotifyInput): Promise<NotifyResult> => {
  const result: NotifyResult = { recipients: [], totals: emptyTotals() };

  try {
    const msg = readMessage(input);
    if (typeof msg === 'string') {
      logger.warn('Notification not sent: invalid input', { reason: msg, category: input?.category });
      return result;
    }

    const userIds = Array.from(
      new Set((input.userIds || []).map(id => String(id)).filter(id => Types.ObjectId.isValid(id)))
    );
    if (userIds.length === 0) return result;

    const requested = new Set<DeliveryChannel>(
      input.channels?.length ? input.channels.filter(c => DELIVERY_CHANNELS.includes(c)) : DELIVERY_CHANNELS
    );
    const available = channelAvailability();

    const [users, preferences] = await Promise.all([
      User.find({ _id: { $in: userIds } }).select('name email phone status').lean(),
      NotificationPreference.find({ user: { $in: userIds } }).select('user categories').lean()
    ]);
    const userById = new Map(users.map(u => [String(u._id), u]));
    const prefByUser = new Map(preferences.map(p => [String(p.user), p]));

    for (let i = 0; i < userIds.length; i += BATCH_SIZE) {
      const batch = userIds.slice(i, i + BATCH_SIZE);
      const delivered = await Promise.all(
        batch.map(async userId => {
          const user: any = userById.get(userId);
          if (!user || user.status !== 'active') {
            return { userId, channels: allChannels(skipped('recipient not found or not active')) };
          }
          const recipient: Recipient = { id: userId, name: user.name, email: user.email || undefined, phone: user.phone || undefined };
          const switches = resolveSwitches(prefByUser.get(userId) as any, msg.category);
          return { userId, channels: await deliverToUser(recipient, switches, msg, requested, available) };
        })
      );
      result.recipients.push(...delivered);
    }

    for (const { userId, channels } of result.recipients) {
      for (const channel of DELIVERY_CHANNELS) {
        const outcome = channels[channel];
        result.totals[channel][outcome.status] += 1;
        if (outcome.status === 'failed') {
          logger.warn('Notification channel failed', { channel, userId, category: msg.category, reason: outcome.reason });
        }
      }
    }
    logger.info('Notification delivered', { category: msg.category, recipients: result.recipients.length, totals: result.totals });
  } catch (error: any) {
    logger.error('Notification delivery error', { category: input?.category, message: error?.message });
  }

  return result;
};

/**
 * Sends a test message on one channel to [userId], ignoring their preferences, so an
 * administrator can check a provider's setup end to end.
 */
export const sendTestMessage = async (userId: string, channel: DeliveryChannel, company: string): Promise<ChannelOutcome> => {
  const user: any = await User.findById(userId).select('name email phone').lean();
  if (!user) return skipped('recipient not found');

  const label = { inApp: 'in-app', email: 'email', sms: 'SMS', whatsapp: 'WhatsApp', push: 'push' }[channel];
  const msg: OutgoingMessage = {
    title: `${company} test notification`,
    message: `This is a test ${label} message from ${company}. If you can read it, ${label} delivery works.`,
    link: '/dashboard',
    category: 'system',
    priority: 'low'
  };
  if (channel === 'inApp') return attempt('inApp', () => sendInApp(userId, msg));

  const recipient: Recipient = { id: userId, name: user.name, email: user.email || undefined, phone: user.phone || undefined };
  const outcome = await attempt(channel, () => SENDERS[channel](recipient, msg));
  if (outcome.status === 'failed') {
    logger.warn('Test notification failed', { channel, userId, reason: outcome.reason });
  }
  return outcome;
};

export const deliveryService = { notify, sendTestMessage, channelAvailability };
export default deliveryService;
