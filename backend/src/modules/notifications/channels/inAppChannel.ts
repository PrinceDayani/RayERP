import Notification, { INotification } from '../../../models/Notification';
import NotificationEmitter from '../../../utils/notificationEmitter';
import { logger } from '../../../utils/logger';
import { ChannelOutcome, NotificationCategory, OutgoingMessage, SENT, failed } from '../notificationTypes';

// The bell list predates categories; each category shows under the closest existing type.
const TYPE_BY_CATEGORY: Record<NotificationCategory, INotification['type']> = {
  approvals: 'info',
  attendance: 'info',
  tasks: 'task',
  projects: 'project',
  finance: 'budget',
  compliance: 'warning',
  safety: 'warning',
  quality: 'info',
  equipment: 'info',
  system: 'system'
};

/** Stores the notification for the bell list, then pushes it to the user's open sessions. */
export const sendInApp = async (userId: string, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  const type = TYPE_BY_CATEGORY[msg.category];
  const metadata = { ...msg.metadata, category: msg.category };

  let id: string;
  try {
    const doc = await Notification.create({
      userId,
      type,
      title: msg.title,
      message: msg.message,
      priority: msg.priority,
      actionUrl: msg.link,
      metadata
    });
    id = doc._id.toString();
  } catch (error: any) {
    return failed(`in-app: ${error?.message || 'could not save notification'}`);
  }

  // Saved notifications appear on the next page load even if the live push fails.
  try {
    NotificationEmitter.sendToRoom(`user-${userId}`, {
      id,
      type,
      title: msg.title,
      message: msg.message,
      priority: msg.priority,
      userId,
      actionUrl: msg.link,
      metadata
    }, { push: false });
  } catch (error: any) {
    logger.warn('In-app notification saved but not pushed live', { userId, message: error?.message });
  }
  return SENT;
};
