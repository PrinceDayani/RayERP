import api from './api';
import { withCsrf } from './csrf';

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
  'system',
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const OPTIONAL_CHANNELS = ['email', 'sms', 'whatsapp', 'push'] as const;
export type OptionalChannel = (typeof OPTIONAL_CHANNELS)[number];
export type DeliveryChannel = 'inApp' | OptionalChannel;

export const CATEGORY_LABELS: Record<NotificationCategory, { label: string; description: string }> = {
  approvals: { label: 'Approvals', description: 'Requests waiting for you and decisions on yours' },
  attendance: { label: 'Attendance', description: 'Check-ins, regularisation and leave' },
  tasks: { label: 'Tasks', description: 'Assignments, due dates and comments' },
  projects: { label: 'Projects', description: 'Project updates and access requests' },
  finance: { label: 'Finance', description: 'Budgets, payments and vouchers' },
  compliance: { label: 'Compliance', description: 'Guarantees, insurance and licences nearing expiry' },
  safety: { label: 'Safety', description: 'Incidents and safety observations' },
  quality: { label: 'Quality', description: 'Inspections and non-conformances' },
  equipment: { label: 'Equipment', description: 'Plant and machinery' },
  system: { label: 'System', description: 'Account and system notices' },
};

export const CHANNEL_LABELS: Record<DeliveryChannel, string> = {
  inApp: 'In-app',
  email: 'Email',
  sms: 'SMS',
  whatsapp: 'WhatsApp',
  push: 'Push',
};

export type ChannelSwitches = { inApp: true } & Record<OptionalChannel, boolean>;

export interface NotificationPreferences {
  categories: Record<NotificationCategory, ChannelSwitches>;
  /** Whether the administrator has set up each provider. */
  available: Record<OptionalChannel, boolean>;
  /** Whether the signed-in user has an email address and a phone number on file. */
  contact: { email: boolean; phone: boolean };
  /** Devices registered for push. */
  devices: number;
}

export type PreferenceChanges = Partial<Record<NotificationCategory, Partial<Record<OptionalChannel, boolean>>>>;

export type ChannelOutcome =
  | { status: 'sent' }
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; reason: string };

const BASE = '/notifications/delivery';

export const notificationPreferencesAPI = {
  get: () => api.get(`${BASE}/preferences`).then(r => r.data.data as NotificationPreferences),

  update: (categories: PreferenceChanges) =>
    withCsrf(headers => api.put(`${BASE}/preferences`, { categories }, { headers })).then(
      r => r.data.data as NotificationPreferences
    ),

  /** Administrators: send a test on one channel, or all, to yourself. */
  testChannel: (channel: DeliveryChannel | 'all') =>
    withCsrf(headers => api.post(`${BASE}/test-channel`, { channel }, { headers, timeout: 30000 })).then(
      r => r.data.data as Partial<Record<DeliveryChannel, ChannelOutcome>>
    ),
};
