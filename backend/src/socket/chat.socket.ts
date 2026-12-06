import { Socket } from "socket.io";
import mongoose from "mongoose";
import Chat from "../models/Chat";
import { logger } from "../utils/logger";
import { isRoot } from "../utils/effectivePermissions";

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

const isChatId = (chatId: unknown): chatId is string =>
  typeof chatId === 'string' && mongoose.Types.ObjectId.isValid(chatId);

export const setupChatHandlers = (socket: AuthenticatedSocket) => {
  // Only participants join a chat room; Root monitors every chat, as in the chat API.
  socket.on("join_chat", async (chatId) => {
    try {
      if (!isChatId(chatId)) return;
      const allowed = isRoot(socket.data.user) || !!(await Chat.exists({ _id: chatId, participants: socket.userId }));
      if (!allowed) {
        logger.warn(`Socket ${socket.id} refused chat ${chatId}: not a participant`);
        return;
      }
      socket.join(chatId);
      socket.to(chatId).emit("user_joined_chat", {
        userId: socket.userId,
        chatId,
        timestamp: new Date().toISOString()
      });
      logger.info(`Socket ${socket.id} joined chat ${chatId}`);
    } catch (error: any) {
      logger.error('Joining chat room failed', { socketId: socket.id, message: error?.message });
    }
  });

  socket.on("leave_chat", (chatId) => {
    if (!isChatId(chatId) || !socket.rooms.has(chatId)) return;
    socket.leave(chatId);
    socket.to(chatId).emit("user_left_chat", {
      userId: socket.userId,
      chatId,
      timestamp: new Date().toISOString()
    });
    logger.info(`Socket ${socket.id} left chat ${chatId}`);
  });

  // Typing state is relayed only into a chat this socket joined, under its own user id.
  socket.on("typing", (data) => {
    const chatId = data?.chatId;
    if (!isChatId(chatId) || !socket.rooms.has(chatId)) return;
    socket.to(chatId).emit("user_typing", {
      userId: socket.userId,
      chatId,
      timestamp: new Date().toISOString()
    });
  });

  socket.on("stop_typing", (data) => {
    const chatId = data?.chatId;
    if (!isChatId(chatId) || !socket.rooms.has(chatId)) return;
    socket.to(chatId).emit("user_stop_typing", {
      userId: socket.userId,
      chatId,
      timestamp: new Date().toISOString()
    });
  });
};
