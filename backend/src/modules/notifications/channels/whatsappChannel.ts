import axios from 'axios';
import { ChannelOutcome, NOT_CONFIGURED, OutgoingMessage, Recipient, SENT, skipped } from '../notificationTypes';
import { PROVIDER_TIMEOUT_MS, clip, providerFailure } from './providerError';

// Business-initiated WhatsApp messages must use an approved template. Templates here take two
// body variables: {{1}} the title and {{2}} the message.
const TITLE_MAX = 60;
const MESSAGE_MAX = 900;
const DEFAULT_GRAPH_VERSION = 'v23.0';

const provider = (): string => (process.env.WHATSAPP_PROVIDER || '').trim().toLowerCase();

export const whatsappConfigured = (): boolean => {
  switch (provider()) {
    case 'meta':
      return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_TEMPLATE_NAME);
    case 'twilio':
      return Boolean(
        process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN &&
          process.env.TWILIO_WHATSAPP_FROM &&
          process.env.TWILIO_WHATSAPP_CONTENT_SID
      );
    default:
      return false;
  }
};

// WhatsApp Cloud API template message.
const sendViaMeta = async (phone: string, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  const version = process.env.WHATSAPP_GRAPH_VERSION || DEFAULT_GRAPH_VERSION;
  await axios.post(
    `https://graph.facebook.com/${encodeURIComponent(version)}/${encodeURIComponent(process.env.WHATSAPP_PHONE_NUMBER_ID as string)}/messages`,
    {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: phone.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: process.env.WHATSAPP_TEMPLATE_NAME,
        language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: clip(msg.title, TITLE_MAX) },
              { type: 'text', text: clip(msg.message, MESSAGE_MAX) }
            ]
          }
        ]
      }
    },
    {
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      timeout: PROVIDER_TIMEOUT_MS
    }
  );
  return SENT;
};

// Twilio WhatsApp with an approved Content template.
const sendViaTwilio = async (phone: string, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  const sid = process.env.TWILIO_ACCOUNT_SID as string;
  const from = (process.env.TWILIO_WHATSAPP_FROM as string).replace(/^whatsapp:/, '');
  await axios.post(
    `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    new URLSearchParams({
      To: `whatsapp:${phone}`,
      From: `whatsapp:${from}`,
      ContentSid: process.env.TWILIO_WHATSAPP_CONTENT_SID as string,
      ContentVariables: JSON.stringify({ 1: clip(msg.title, TITLE_MAX), 2: clip(msg.message, MESSAGE_MAX) })
    }).toString(),
    {
      auth: { username: sid, password: process.env.TWILIO_AUTH_TOKEN as string },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: PROVIDER_TIMEOUT_MS
    }
  );
  return SENT;
};

export const sendWhatsapp = async (recipient: Recipient, msg: OutgoingMessage): Promise<ChannelOutcome> => {
  if (!whatsappConfigured()) return skipped(NOT_CONFIGURED);
  if (!recipient.phone) return skipped('no phone number');

  const name = provider() === 'meta' ? 'WhatsApp Cloud API' : 'Twilio WhatsApp';
  try {
    return provider() === 'meta' ? await sendViaMeta(recipient.phone, msg) : await sendViaTwilio(recipient.phone, msg);
  } catch (error) {
    return providerFailure(name, error, recipient.phone);
  }
};
