import axios from 'axios';
import { ChannelOutcome, NOT_CONFIGURED, OutgoingMessage, Recipient, SENT, failed, skipped } from '../notificationTypes';
import { PROVIDER_TIMEOUT_MS, clip, providerFailure } from './providerError';

// TRAI DLT templates allow at most 30 characters per {#var#}.
const DLT_VAR_MAX = 30;
// Two SMS segments.
const TWILIO_BODY_MAX = 320;

const provider = (): string => (process.env.SMS_PROVIDER || '').trim().toLowerCase();

export const smsConfigured = (): boolean => {
  switch (provider()) {
    case 'msg91':
      return Boolean(process.env.SMS_API_KEY && process.env.SMS_TEMPLATE_ID);
    case 'twilio':
      return Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM);
    default:
      return false;
  }
};

// MSG91 Flow API. The DLT template must use ##var1## for the title and ##var2## for the message.
const sendViaMsg91 = async (phone: string, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  const sender = process.env.SMS_SENDER_ID;
  const { data } = await axios.post(
    'https://control.msg91.com/api/v5/flow/',
    {
      template_id: process.env.SMS_TEMPLATE_ID,
      short_url: '0',
      ...(sender ? { sender } : {}),
      recipients: [
        { mobiles: phone.replace(/^\+/, ''), var1: clip(msg.title, DLT_VAR_MAX), var2: clip(msg.message, DLT_VAR_MAX) }
      ]
    },
    {
      headers: { authkey: process.env.SMS_API_KEY as string, accept: 'application/json', 'content-type': 'application/json' },
      timeout: PROVIDER_TIMEOUT_MS
    }
  );
  // MSG91 answers HTTP 200 with type "error" for rejected requests.
  if (data?.type === 'error') return failed(`MSG91: ${String(data.message || 'request rejected').slice(0, 200)}`);
  return SENT;
};

const sendViaTwilio = async (phone: string, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  const sid = process.env.TWILIO_ACCOUNT_SID as string;
  await axios.post(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    new URLSearchParams({
      To: phone,
      From: process.env.TWILIO_FROM as string,
      Body: clip(`${msg.title}: ${msg.message}`, TWILIO_BODY_MAX)
    }).toString(),
    {
      auth: { username: sid, password: process.env.TWILIO_AUTH_TOKEN as string },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: PROVIDER_TIMEOUT_MS
    }
  );
  return SENT;
};

export const sendSms = async (recipient: Recipient, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  if (!smsConfigured()) return skipped(NOT_CONFIGURED);
  if (!recipient.phone) return skipped('no phone number');

  const name = provider() === 'msg91' ? 'MSG91' : 'Twilio';
  try {
    return name === 'MSG91' ? await sendViaMsg91(recipient.phone, msg) : await sendViaTwilio(recipient.phone, msg);
  } catch (error) {
    return providerFailure(name, error, recipient.phone);
  }
};
