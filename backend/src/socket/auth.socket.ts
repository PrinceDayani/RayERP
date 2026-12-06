import { Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { logger } from "../utils/logger";
import User, { IUser } from "../models/User";
import UserSession from "../models/UserSession";
import { SecurityPolicy } from "../models/SecurityPolicy";
import { hasPermission, isAdmin, isRoot } from "../utils/effectivePermissions";

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

// Shared rooms. Membership is decided on the server from the authenticated user.
export const ADMIN_ROOM = 'admin-room';
export const ROOT_ROOM = 'root-users';
// Holders of dashboard.overview: company-wide figures, including financials.
export const DASHBOARD_OVERVIEW_ROOM = 'dashboard-overview';

export interface SocketIdentity {
  user: IUser;
  sessionId: string;
}

const readCookie = (header: string | undefined, name: string): string | undefined => {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    if (separator > 0 && part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
};

// Tokens the client offered: the Socket.IO auth payload, a Bearer header (native
// clients) or the httpOnly token cookie (web). Each is verified in full.
export const handshakeTokens = (socket: Socket): string[] => {
  const { auth, headers } = socket.handshake;
  const authorization = headers.authorization;
  const candidates = [
    auth?.token,
    typeof authorization === 'string' && authorization.startsWith('Bearer ') ? authorization.slice(7) : undefined,
    readCookie(headers.cookie, 'token')
  ];
  return Array.from(new Set(candidates.filter(
    (token): token is string => typeof token === 'string' && token !== '' && token !== 'undefined' && token !== 'null'
  )));
};

/**
 * The checks `protect` applies to an HTTP request: an access token (never a refresh token
 * or the interim token issued before two-factor verification), a live session for it
 * within the idle timeout, and an existing user whose account is active. The device
 * fingerprint binding is left out because Socket.IO requests do not carry the client's
 * fingerprint header. Resolves to null when any check fails.
 */
export const verifySocketToken = async (token: string): Promise<SocketIdentity | null> => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    logger.error('JWT_SECRET is not defined in environment variables');
    return null;
  }

  let decoded: any;
  try {
    decoded = jwt.verify(token, secret);
  } catch (error: any) {
    logger.debug('Socket token rejected', { reason: error?.message });
    return null;
  }
  if (!decoded || decoded.type !== 'access' || typeof decoded.id !== 'string') return null;

  const session = await UserSession.findOne({
    tokenHash: UserSession.hashToken(token),
    isActive: true,
    expiresAt: { $gt: new Date() }
  }).select('user lastActive').lean();
  if (!session || session.user.toString() !== decoded.id) return null;

  const policy = await SecurityPolicy.getPolicy();
  if (policy.sessionTimeoutMinutes > 0 && session.lastActive) {
    const idleMs = Date.now() - new Date(session.lastActive).getTime();
    if (idleMs > policy.sessionTimeoutMinutes * 60000) return null;
  }

  const user = await User.findById(decoded.id).populate('role').select('-password');
  if (!user || (user.status || 'active') !== 'active') return null;

  return { user, sessionId: session._id.toString() };
};

// True while the session behind a connection is still usable and the account active.
export const isSocketSessionLive = async (sessionId: string, userId: string): Promise<boolean> => {
  const [session, user] = await Promise.all([
    UserSession.exists({ _id: sessionId, isActive: true, expiresAt: { $gt: new Date() } }),
    User.findById(userId).select('status').lean()
  ]);
  return !!session && !!user && (user.status || 'active') === 'active';
};

// The user's own rooms (both naming styles the emitters use), plus the shared rooms
// the user qualifies for.
export const joinIdentityRooms = async (socket: Socket, user: IUser) => {
  const id = user._id.toString();
  socket.join([`user-${id}`, `user:${id}`]);
  if (isRoot(user)) socket.join(ROOT_ROOM);
  if (await isAdmin(user)) socket.join(ADMIN_ROOM);
  if (await hasPermission(user, 'dashboard.overview')) socket.join(DASHBOARD_OVERVIEW_ROOM);
};

export const setupAuthHandlers = (socket: AuthenticatedSocket) => {
  // The connection was authenticated during the handshake. A token sent here cannot
  // change the identity; the event is acknowledged for clients that still send it.
  socket.on("authenticate", () => {
    if (!socket.userId) {
      socket.emit("auth_error", "Authentication failed");
      return;
    }
    socket.emit("auth_success", {
      userId: socket.userId,
      timestamp: new Date().toISOString()
    });
  });
};
