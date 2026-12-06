import { Server as SocketServer, Socket } from "socket.io";
import mongoose from "mongoose";
import { logger } from "../utils/logger";
import { IUser } from "../models/User";
import { hasProjectAccess } from "../modules/projects/permissions/permissionController";
import { setupAuthHandlers, handshakeTokens, verifySocketToken, joinIdentityRooms, isSocketSessionLive, ADMIN_ROOM } from "./auth.socket";
import { setupChatHandlers } from "./chat.socket";
import { setupNotificationHandlers } from "./notification.socket";
import { setupRealtimeHandlers, startRealTimeUpdates } from "./realtime.socket";
import { setupSettingsHandlers } from "./settings.socket";
import { setupConnectionHandlers } from "./connection.socket";

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

// How often an open connection re-checks that its session and account are still valid.
const SESSION_RECHECK_MS = 5 * 60 * 1000;

export const setupSocketHandlers = (io: SocketServer) => {
  io.on("connection", async (socket: AuthenticatedSocket) => {
    const userId = socket.userId as string;
    logger.info(`User connected: ${socket.id}`);

    // Room joins handled outside this folder take ids from the client; check them
    // against the authenticated user before any handler runs.
    socket.use(async ([event, data], next) => {
      if (event !== 'finance:subscribe') return next();
      try {
        const { projectId, userId: requestedUserId } = data || {};
        if (requestedUserId !== undefined && String(requestedUserId) !== userId) {
          return next(new Error('Forbidden'));
        }
        if (projectId !== undefined && !(
          typeof projectId === 'string' &&
          mongoose.Types.ObjectId.isValid(projectId) &&
          await hasProjectAccess(userId, projectId)
        )) {
          return next(new Error('Forbidden'));
        }
        next();
      } catch (error: any) {
        logger.error('Socket subscription check failed', { socketId: socket.id, message: error?.message });
        next(new Error('Forbidden'));
      }
    });

    // Setup all handlers
    setupConnectionHandlers(socket);
    setupAuthHandlers(socket);
    setupChatHandlers(socket);
    setupNotificationHandlers(socket);
    setupRealtimeHandlers(socket, io);
    setupSettingsHandlers(socket);

    // Ends the connection once its session is revoked or expires, or the account is deactivated.
    const sessionCheck = setInterval(async () => {
      try {
        if (!(await isSocketSessionLive(socket.data.sessionId, userId))) {
          socket.emit("auth_error", "Session ended");
          socket.disconnect(true);
        }
      } catch (error: any) {
        logger.error('Socket session re-check failed', { socketId: socket.id, message: error?.message });
      }
    }, SESSION_RECHECK_MS);
    socket.on("disconnect", () => clearInterval(sessionCheck));

    try {
      await joinIdentityRooms(socket, socket.data.user as IUser);
      logger.info(`User ${userId} joined their rooms`);
      socket.emit("auth_success", {
        userId,
        timestamp: new Date().toISOString()
      });
      // Server statistics are for administrators only.
      if (socket.rooms.has(ADMIN_ROOM)) {
        startRealTimeUpdates(socket, userId, io);
      }
    } catch (error: any) {
      logger.error('Socket room setup failed', { socketId: socket.id, message: error?.message });
      socket.disconnect(true);
    }
  });
};

// Every connection must carry a valid access token for a live session; there are no
// anonymous sockets, so no broadcast reaches a signed-out client.
export const setupSocketAuth = (io: SocketServer) => {
  io.use(async (socket, next) => {
    try {
      for (const token of handshakeTokens(socket)) {
        const identity = await verifySocketToken(token);
        if (identity) {
          (socket as AuthenticatedSocket).userId = identity.user._id.toString();
          socket.data.user = identity.user;
          socket.data.sessionId = identity.sessionId;
          return next();
        }
      }
      logger.debug('Socket connection refused: no valid session', { socketId: socket.id });
      next(new Error('Authentication required'));
    } catch (error) {
      logger.error("Socket authentication failed:", {
        error: error instanceof Error ? error.message : 'Unknown error',
        socketId: socket.id,
        timestamp: new Date().toISOString()
      });
      next(new Error('Authentication failed'));
    }
  });
};
