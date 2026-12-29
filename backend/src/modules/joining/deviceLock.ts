import { Request } from 'express';
import User from '../../models/User';
import { logger } from '../../utils/logger';

// The Ray Site app sends the phone's id in this header on every request; the web never does.
export const DEVICE_HEADER = 'X-Device-Id';
// App 1.1.4+ also sends the random per-install id that earlier versions used, when the phone has one.
const PREVIOUS_DEVICE_HEADER = 'X-Previous-Device-Id';
export const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

export interface DeviceRefusal {
  status: number;
  body: { success: false; message: string; code: string };
}

const refusal = (status: number, code: string, message: string): DeviceRefusal => ({
  status,
  body: { success: false, message, code }
});

export const DEVICE_IN_USE_MESSAGE = 'This phone is already registered to another account.';
const DEVICE_LOCKED_MESSAGE = 'Your account is locked to another phone. Ask your reporting manager to reset it.';

/** The device id a request carries, or undefined when the header is absent (web). */
export const requestDeviceId = (req: Request): string | undefined => {
  const value = req.get(DEVICE_HEADER);
  return typeof value === 'string' ? value.trim() : undefined;
};

/** The random id an earlier app version made on this phone, when the app sends one. */
export const requestPreviousDeviceId = (req: Request): string | undefined => {
  const value = req.get(PREVIOUS_DEVICE_HEADER)?.trim();
  return value && DEVICE_ID_PATTERN.test(value) ? value : undefined;
};

/**
 * An account locked to the random id an earlier app version made is moved to the phone's stable id,
 * when the same request proves it holds that old id. True when the account is now on `deviceId`.
 */
const moveToStableId = async (req: Request, userId: string, boundDeviceId: string, deviceId: string): Promise<boolean> => {
  const previous = requestPreviousDeviceId(req);
  if (!previous || previous !== boundDeviceId) return false;
  try {
    const result = await User.updateOne(
      { _id: userId, boundDeviceId: previous },
      { $set: { boundDeviceId: deviceId, deviceBoundAt: new Date() } }
    );
    if (result.modifiedCount === 0) {
      // A concurrent request moved it first.
      const current = await User.findById(userId).select('+boundDeviceId').lean();
      return current?.boundDeviceId === deviceId;
    }
  } catch (error: any) {
    // The stable id is already bound to another account.
    if (error?.code === 11000) return false;
    throw error;
  }
  logger.info(`Phone lock for user ${userId} moved to the phone's stable id`);
  return true;
};

/**
 * Device lock for password sign-in. Without the X-Device-Id header nothing is checked. With it:
 * the id must be well formed, must not be bound to another account, and must match this account's
 * bound device. An account with no device yet gets this one when `bind` is set (the two-factor
 * user is checked at the password step and bound only once the second factor is verified).
 * An account an administrator exempted signs in from any phone and is never bound to one.
 */
export const checkLoginDevice = async (req: Request, userId: string, bind: boolean): Promise<DeviceRefusal | null> => {
  const deviceId = requestDeviceId(req);
  if (deviceId === undefined) return null;
  if (!DEVICE_ID_PATTERN.test(deviceId)) {
    return refusal(400, 'DEVICE_ID_INVALID', 'This phone could not be identified. Update the app and try again.');
  }

  const [owner, user] = await Promise.all([
    User.exists({ boundDeviceId: deviceId, _id: { $ne: userId } }),
    User.findById(userId).select('deviceLockExempt +boundDeviceId').lean()
  ]);
  if (user?.deviceLockExempt) return null;
  if (owner) return refusal(403, 'DEVICE_IN_USE', DEVICE_IN_USE_MESSAGE);
  if (user?.boundDeviceId) {
    if (user.boundDeviceId === deviceId || (await moveToStableId(req, userId, user.boundDeviceId, deviceId))) return null;
    return refusal(403, 'DEVICE_LOCKED', DEVICE_LOCKED_MESSAGE);
  }
  if (!bind) return null;

  try {
    const result = await User.updateOne(
      { _id: userId, boundDeviceId: { $exists: false }, deviceLockExempt: { $ne: true } },
      { $set: { boundDeviceId: deviceId, deviceBoundAt: new Date() } }
    );
    if (result.modifiedCount === 0) {
      // A concurrent sign-in bound a device first.
      const current = await User.findById(userId).select('deviceLockExempt +boundDeviceId').lean();
      if (current?.deviceLockExempt) return null;
      if (current?.boundDeviceId !== deviceId) return refusal(403, 'DEVICE_LOCKED', DEVICE_LOCKED_MESSAGE);
    }
  } catch (error: any) {
    if (error?.code === 11000) return refusal(403, 'DEVICE_IN_USE', DEVICE_IN_USE_MESSAGE);
    throw error;
  }
  logger.info(`Phone bound to user ${userId} at sign-in`);
  return null;
};

/** Token refresh: true when the request names a phone other than the account's bound one. */
export const isOtherDevice = async (req: Request, userId: string): Promise<boolean> => {
  const deviceId = requestDeviceId(req);
  if (deviceId === undefined) return false;
  const user = await User.findById(userId).select('deviceLockExempt +boundDeviceId').lean();
  if (!user?.boundDeviceId || user.deviceLockExempt || user.boundDeviceId === deviceId) return false;
  return !(await moveToStableId(req, userId, user.boundDeviceId, deviceId));
};
