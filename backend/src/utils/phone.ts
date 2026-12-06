// Login phone numbers are stored in E.164 (+919876543210), the format Firebase puts in its ID tokens.

const INDIAN_MOBILE = /^[6-9]\d{9}$/;
const E164 = /^\+[1-9]\d{7,14}$/;

/**
 * Normalises a phone number typed by a person or stored on an Employee record.
 * Numbers without a country code are treated as Indian mobiles.
 * Returns null for anything that cannot be a mobile number.
 *
 *   "98765 43210" | "098765-43210" | "919876543210" | "+91 98765 43210" -> "+919876543210"
 *   "+971 50 123 4567" -> "+971501234567"
 *   "2267890123" (landline) | "12345" -> null
 */
export function normalizePhone(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');

  if (trimmed.startsWith('+')) {
    if (digits.startsWith('91')) {
      return INDIAN_MOBILE.test(digits.slice(2)) ? `+${digits}` : null;
    }
    return E164.test(`+${digits}`) ? `+${digits}` : null;
  }

  const local =
    digits.length === 10 ? digits :
    digits.length === 11 && digits.startsWith('0') ? digits.slice(1) :
    digits.length === 12 && digits.startsWith('91') ? digits.slice(2) :
    null;

  return local && INDIAN_MOBILE.test(local) ? `+91${local}` : null;
}

export const INVALID_PHONE_MESSAGE = 'Enter a valid mobile number, e.g. 98765 43210';
export const DUPLICATE_PHONE_MESSAGE = 'This phone number is already used by another user';

/** True when a save failed on the unique User.phone index. */
export const isDuplicatePhoneError = (error: any): boolean => error?.code === 11000 && !!error?.keyPattern?.phone;

/** "+919876543210" -> "******3210", for logs. */
export function maskPhone(phone: string): string {
  return `******${phone.slice(-4)}`;
}
