import { pushEnabled, sendPush as sendToPhones } from '../../../utils/pushSender';
import { ChannelOutcome, NOT_CONFIGURED, OutgoingMessage, Recipient, SENT, failed, skipped } from '../notificationTypes';

// The same sender and phones as every other push: FIREBASE_SERVICE_ACCOUNT, and the tokens the
// Ray Site app registers on the user (POST /api/push/token).
export const pushConfigured = (): boolean => pushEnabled();

export const sendPush = async (recipient: Recipient, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  const outcome = await sendToPhones(recipient.id, {
    title: msg.title,
    message: msg.message,
    priority: msg.priority,
    actionUrl: msg.link,
    metadata: msg.metadata
  });
  if (outcome === 'sent') return SENT;
  if (outcome === 'off') return skipped(NOT_CONFIGURED);
  if (outcome === 'no-devices') return skipped('no registered devices');
  return failed('FCM: not delivered to any registered phone');
};
