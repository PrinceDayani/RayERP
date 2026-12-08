import axios from 'axios';
import { maskPhone } from '../../../utils/phone';
import { ChannelOutcome, failed } from '../notificationTypes';

const MAX_REASON = 300;

/** Replaces every spelling of [phone] a provider might echo back with its masked form. */
const redactPhone = (text: string, phone?: string): string => {
  if (!phone) return text;
  const masked = maskPhone(phone);
  const digits = phone.replace(/\D/g, '');
  return [phone, digits, digits.slice(-10)]
    .filter(variant => variant.length >= 6)
    .reduce((out, variant) => out.split(variant).join(masked), text);
};

/**
 * A failed outcome from a provider call: the HTTP status and the provider's own error text, never
 * request headers (which carry API keys) and never the recipient's full phone number.
 */
export const providerFailure = (provider: string, error: unknown, phone?: string): ChannelOutcome => {
  let reason: string;
  if (axios.isAxiosError(error)) {
    const data: any = error.response?.data;
    const detail =
      data?.error?.message ||
      data?.message ||
      (typeof data === 'string' ? data : '') ||
      error.code ||
      error.message;
    reason = error.response ? `${provider} HTTP ${error.response.status}: ${detail}` : `${provider}: ${detail}`;
  } else {
    reason = `${provider}: ${error instanceof Error ? error.message : 'unknown error'}`;
  }
  return failed(redactPhone(String(reason), phone).slice(0, MAX_REASON));
};

/** Collapses whitespace and cuts [text] to [max] characters, ending with an ellipsis when cut. */
export const clip = (text: string, max: number): string => {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
};

export const PROVIDER_TIMEOUT_MS = 10000;
