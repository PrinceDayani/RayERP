export const NOTIFICATION_CATEGORIES = [
  'approvals',
  'attendance',
  'tasks',
  'projects',
  'finance',
  'compliance',
  'safety',
  'quality',
  'equipment',
  'system'
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const DELIVERY_CHANNELS = ['inApp', 'email', 'sms', 'whatsapp', 'push'] as const;
export type DeliveryChannel = (typeof DELIVERY_CHANNELS)[number];

// Channels a user can switch per category. In-app is always on.
export const OPTIONAL_CHANNELS = ['email', 'sms', 'whatsapp', 'push'] as const;
export type OptionalChannel = (typeof OPTIONAL_CHANNELS)[number];

export const NOTIFICATION_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export type ChannelSwitches = Record<OptionalChannel, boolean>;

const EMAIL_BY_DEFAULT: NotificationCategory[] = ['approvals', 'compliance'];

/** What a user gets for [category] until they change it: email for approvals and compliance, push everywhere. */
export const defaultChannelSwitches = (category: NotificationCategory): ChannelSwitches => ({
  email: EMAIL_BY_DEFAULT.includes(category),
  sms: false,
  whatsapp: false,
  push: true
});

export type ChannelOutcome =
  | { status: 'sent' }
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; reason: string };

export const SENT: ChannelOutcome = { status: 'sent' };
export const skipped = (reason: string): ChannelOutcome => ({ status: 'skipped', reason });
export const failed = (reason: string): ChannelOutcome => ({ status: 'failed', reason });

export const NOT_CONFIGURED = 'not configured';

/** One message as every channel sees it, already trimmed and length-limited. */
export interface OutgoingMessage {
  title: string;
  message: string;
  /** In-app path such as "/dashboard/compliance/<id>". */
  link?: string;
  category: NotificationCategory;
  priority: NotificationPriority;
  metadata?: Record<string, unknown>;
}

export interface Recipient {
  id: string;
  name: string;
  email?: string;
  /** E.164, from User.phone. */
  phone?: string;
}
