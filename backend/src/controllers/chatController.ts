import { Request, Response } from 'express';
import Chat from '../models/Chat';
import User from '../models/User';
import ActivityLog from '../models/ActivityLog';
import Notification from '../models/Notification';
import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';
import { registerCacheInvalidator } from '../utils/dashboardCache';
import { logger } from '../utils/logger';

// Chat cache with 2min TTL - per user
let chatsCache: Map<string, { data: any; timestamp: number }> = new Map();
let messagesCache: Map<string, { data: any; timestamp: number }> = new Map();
const CACHE_TTL = 120000; // 2 minutes

const clearChatCacheForUser = (userId: string) => {
  // Clear user's chat list cache
  chatsCache.delete(`chats_${userId}`);
  
  // Clear message caches for chats involving this user
  for (const key of messagesCache.keys()) {
    if (key.includes(userId)) {
      messagesCache.delete(key);
    }
  }
};

const clearChatCacheForChat = (chatId: string, participantIds: string[]) => {
  // Clear message cache for this chat
  messagesCache.delete(`messages_${chatId}`);
  
  // Clear chat list cache for all participants
  participantIds.forEach(id => {
    chatsCache.delete(`chats_${id}`);
  });
};

registerCacheInvalidator(() => {
  chatsCache.clear();
  messagesCache.clear();
});

const MESSAGE_TYPES = ['text', 'file', 'image'] as const;
type MessageType = typeof MESSAGE_TYPES[number];
const MAX_CONTENT_LENGTH = 5000;
const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
// SVG and HTML are deliberately absent: both can carry script.
const ALLOWED_ATTACHMENT_MIME = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'text/csv'
]);
const DATA_URL_PATTERN = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/]+={0,2})$/;
const FILE_NAME_PATTERN = /^[^\\/:*?"<>|\x00-\x1f]{1,255}$/;

interface MessagePayload {
  content: string;
  type: MessageType;
  fileData?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
}

// Returns an error message, or the payload with the attachment size computed server-side.
const validateMessagePayload = (input: any): { error: string } | { payload: MessagePayload } => {
  const { content, type = 'text', fileData, fileName, mimeType } = input || {};

  if (typeof content !== 'string' || !content.trim()) {
    return { error: 'Message content is required' };
  }
  if (content.length > MAX_CONTENT_LENGTH) {
    return { error: `Message must be at most ${MAX_CONTENT_LENGTH} characters` };
  }
  if (!MESSAGE_TYPES.includes(type)) {
    return { error: 'Invalid message type' };
  }

  if (type === 'text') {
    if (fileData !== undefined && fileData !== null) {
      return { error: 'Text messages cannot carry an attachment' };
    }
    return { payload: { content, type } };
  }

  if (typeof fileData !== 'string') {
    return { error: 'Attachment data is required' };
  }
  const match = fileData.match(DATA_URL_PATTERN);
  if (!match) {
    return { error: 'Attachment must be a base64 data URL' };
  }
  const dataMime = match[1];
  if (!ALLOWED_ATTACHMENT_MIME.has(dataMime)) {
    return { error: 'This file type is not allowed' };
  }
  if (typeof mimeType !== 'string' || mimeType.toLowerCase() !== dataMime) {
    return { error: 'Attachment MIME type does not match its data' };
  }
  if (type === 'image' && !dataMime.startsWith('image/')) {
    return { error: 'Image messages must carry an image' };
  }
  if (typeof fileName !== 'string' || !FILE_NAME_PATTERN.test(fileName.trim())) {
    return { error: 'Invalid file name' };
  }

  const base64 = match[2];
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((base64.length * 3) / 4) - padding;
  if (decodedBytes > MAX_ATTACHMENT_BYTES) {
    return { error: 'File size exceeds 5MB limit' };
  }

  return {
    payload: {
      content,
      type,
      fileData,
      fileName: fileName.trim(),
      fileSize: decodedBytes,
      mimeType: dataMime
    }
  };
};

// True when a participant other than the actor is the root user (root only monitors).
const chatHasRootRecipient = async (participants: mongoose.Types.ObjectId[], userId: string) => {
  const others = participants.filter((p) => p.toString() !== userId);
  if (others.length === 0) return false;
  const users = await User.find({ _id: { $in: others } }).select('role').populate('role', 'name');
  return users.some((u) => (u.role as any)?.name?.toLowerCase() === 'root');
};

// Appends a message to a chat, then clears caches, logs, notifies and emits.
const deliverMessage = async (
  req: Request,
  chat: InstanceType<typeof Chat>,
  sender: { name: string; email: string },
  payload: MessagePayload,
  location?: any
) => {
  const userId = (req as any).user.id;
  const chatId = chat._id.toString();
  const { content, type, fileData, fileName, fileSize, mimeType } = payload;

  const userAgent = req.headers['user-agent'] || '';
  const ipAddress = req.ip || req.headers['x-forwarded-for'] || req.socket.remoteAddress;

  const message = {
    sender: userId,
    senderName: sender.name,
    senderEmail: sender.email,
    content,
    timestamp: new Date(),
    read: false,
    type,
    fileData,
    fileName,
    fileSize,
    mimeType,
    metadata: {
      ipAddress: typeof ipAddress === 'string' ? ipAddress : ipAddress?.[0],
      userAgent,
      device: userAgent.includes('Mobile') ? 'Mobile' : 'Desktop',
      browser: userAgent.split('/')[0],
      os: userAgent.includes('Windows') ? 'Windows' : userAgent.includes('Mac') ? 'macOS' : userAgent.includes('Linux') ? 'Linux' : 'Unknown',
      location: location ? {
        latitude: location.latitude,
        longitude: location.longitude,
        city: location.city,
        country: location.country
      } : undefined
    }
  };

  chat.messages.push(message as any);
  chat.lastMessage = content;
  chat.lastMessageTime = new Date();
  await chat.save();

  // Clear cache only for participants of this chat
  const participantIds = chat.participants.map((p: any) => p.toString());
  clearChatCacheForChat(chatId, participantIds);

  const populatedChat = await Chat.findById(chatId)
    .populate('participants', 'name email')
    .populate('messages.sender', 'name email');

  // Create activity log for file/image messages
  if (type === 'file' || type === 'image') {
    await ActivityLog.create({
      user: userId,
      userName: sender.name,
      action: type === 'image' ? 'sent_image' : 'sent_file',
      resource: fileName || content,
      resourceType: 'file',
      status: 'success',
      details: `Sent ${type} in chat: ${fileName || content} (${fileSize ? (fileSize / 1024).toFixed(2) + 'KB' : 'unknown size'})`,
      metadata: { chatId, fileName, fileSize, mimeType },
      ipAddress: typeof ipAddress === 'string' ? ipAddress : ipAddress?.[0] || 'unknown',
      visibility: 'private'
    });
  }

  // Send notifications to other participants
  const otherParticipants = chat.participants.filter((p: any) => p.toString() !== userId);
  for (const participantId of otherParticipants) {
    let notificationMessage = content;
    if (type === 'image') {
      notificationMessage = `📷 ${sender.name} sent an image${content !== fileName ? ': ' + content : ''}`;
    } else if (type === 'file') {
      notificationMessage = `📎 ${sender.name} sent a file: ${fileName || content}`;
    } else {
      notificationMessage = `${sender.name}: ${content.substring(0, 50)}${content.length > 50 ? '...' : ''}`;
    }

    await Notification.create({
      userId: participantId,
      type: 'info',
      title: 'New Message',
      message: notificationMessage,
      priority: 'medium',
      actionUrl: `/dashboard/chat?chatId=${chatId}`,
      metadata: { chatId, messageType: type, senderId: userId }
    });
  }

  const { io } = await import('../server');
  io.to(chatId).emit('chat:message', { chatId, message: populatedChat?.messages[populatedChat.messages.length - 1] });

  // Emit notifications to other participants, in the per-user room each socket joins on auth
  for (const participantId of otherParticipants) {
    io.to(`user-${participantId.toString()}`).emit('notification', {
      type: 'chat',
      message: `New message from ${sender.name}`,
      chatId
    });
  }

  return populatedChat;
};

export const chatController = {
  // Get all chats for current user
  getChats: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const cacheKey = `chats_${userId}`;
      const cached = chatsCache.get(cacheKey);
      
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        return res.json({ success: true, data: cached.data, cached: true });
      }

      const user = await User.findById(userId).populate('role');
      const isRoot = user?.role && (user.role as any).name?.toLowerCase() === 'root';

      const query = isRoot ? {} : { participants: userId };
      const chats = await Chat.find(query)
        .populate('participants', 'name email')
        .populate('groupAdmin', 'name email')
        .populate('messages.sender', 'name email')
        .sort({ lastMessageTime: -1 });
      
      chatsCache.set(cacheKey, { data: chats, timestamp: Date.now() });
      
      res.json({ success: true, data: chats });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },

  // Get or create chat with user
  getOrCreateChat: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { participantId } = req.body;

      const targetUser = await User.findById(participantId).populate('role');
      const isTargetRoot = targetUser?.role && (targetUser.role as any).name?.toLowerCase() === 'root';

      if (isTargetRoot) {
        return res.status(403).json({ success: false, message: 'Cannot create chat with root user' });
      }

      let chat = await Chat.findOne({
        isGroup: false,
        participants: { $all: [userId, participantId] }
      })
        .populate('participants', 'name email')
        .populate('messages.sender', 'name email');

      if (!chat) {
        chat = await Chat.create({
          participants: [userId, participantId],
          isGroup: false,
          messages: []
        });
        chat = await chat.populate('participants', 'name email');
      }

      res.json({ success: true, data: chat });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },

  // Send message
  sendMessage: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { chatId, location } = req.body;

      if (typeof chatId !== 'string' || !mongoose.Types.ObjectId.isValid(chatId)) {
        return res.status(400).json({ success: false, message: 'Invalid chat ID' });
      }

      const validation = validateMessagePayload(req.body);
      if ('error' in validation) {
        return res.status(400).json({ success: false, message: validation.error });
      }

      const chat = await Chat.findById(chatId);
      if (!chat) {
        return res.status(404).json({ success: false, message: 'Chat not found' });
      }

      if (!chat.participants.some((p: any) => p.toString() === userId)) {
        return res.status(403).json({ success: false, message: 'Not authorized' });
      }

      if (await chatHasRootRecipient(chat.participants, userId)) {
        return res.status(403).json({ success: false, message: 'Cannot send messages to root user' });
      }

      const currentUser = await User.findById(userId);
      if (!currentUser) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      const populatedChat = await deliverMessage(req, chat, currentUser, validation.payload, location);

      res.json({ success: true, data: populatedChat });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },

  // Delete a message. Only its sender may delete it.
  deleteMessage: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { chatId, messageId } = req.params;

      if (!mongoose.Types.ObjectId.isValid(chatId) || !mongoose.Types.ObjectId.isValid(messageId)) {
        return res.status(400).json({ success: false, message: 'Invalid chat or message ID' });
      }

      const chat = await Chat.findById(chatId);
      if (!chat) {
        return res.status(404).json({ success: false, message: 'Chat not found' });
      }

      const index = chat.messages.findIndex((m: any) => m._id?.toString() === messageId);
      if (index === -1) {
        return res.status(404).json({ success: false, message: 'Message not found' });
      }

      if (chat.messages[index].sender.toString() !== userId) {
        return res.status(403).json({ success: false, message: 'Only the sender can delete this message' });
      }

      chat.messages.splice(index, 1);
      const last = chat.messages[chat.messages.length - 1];
      chat.lastMessage = last ? last.content : undefined;
      chat.lastMessageTime = last ? last.timestamp : undefined;
      await chat.save();

      clearChatCacheForChat(chatId, chat.participants.map((p: any) => p.toString()));

      const { io } = await import('../server');
      io.to(chatId).emit('chat:message_deleted', { chatId, messageId });

      res.json({ success: true, data: { chatId, messageId } });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },

  // Forward a message into another chat the user takes part in.
  forwardMessage: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { chatId, messageId } = req.params;
      const { targetChatId } = req.body;

      if (
        !mongoose.Types.ObjectId.isValid(chatId) ||
        !mongoose.Types.ObjectId.isValid(messageId) ||
        typeof targetChatId !== 'string' ||
        !mongoose.Types.ObjectId.isValid(targetChatId)
      ) {
        return res.status(400).json({ success: false, message: 'Invalid chat or message ID' });
      }

      const [sourceChat, targetChat] = await Promise.all([
        Chat.findById(chatId),
        Chat.findById(targetChatId)
      ]);
      if (!sourceChat || !targetChat) {
        return res.status(404).json({ success: false, message: 'Chat not found' });
      }

      const isParticipant = (c: InstanceType<typeof Chat>) =>
        c.participants.some((p: any) => p.toString() === userId);
      if (!isParticipant(sourceChat) || !isParticipant(targetChat)) {
        return res.status(403).json({ success: false, message: 'Not authorized' });
      }

      if (await chatHasRootRecipient(targetChat.participants, userId)) {
        return res.status(403).json({ success: false, message: 'Cannot send messages to root user' });
      }

      const original: any = sourceChat.messages.find((m: any) => m._id?.toString() === messageId);
      if (!original) {
        return res.status(404).json({ success: false, message: 'Message not found' });
      }

      // Re-validate: messages stored before attachment checks existed may be unsafe.
      const validation = validateMessagePayload({
        content: original.content,
        type: original.type,
        fileData: original.fileData,
        fileName: original.fileName,
        mimeType: original.mimeType
      });
      if ('error' in validation) {
        return res.status(400).json({ success: false, message: validation.error });
      }

      const currentUser = await User.findById(userId);
      if (!currentUser) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      const populatedChat = await deliverMessage(req, targetChat, currentUser, validation.payload);

      res.json({ success: true, data: populatedChat });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },



  // Get messages for a chat
  getMessages: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const { chatId } = req.params;
      const cacheKey = `messages_${chatId}`;
      const cached = messagesCache.get(cacheKey);
      
      if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
        return res.json({ success: true, data: cached.data, cached: true });
      }

      const chat = await Chat.findById(chatId)
        .populate('messages.sender', 'name email');

      if (!chat) {
        return res.status(404).json({ success: false, message: 'Chat not found' });
      }

      const user = await User.findById(userId).populate('role');
      const isRoot = user?.role && (user.role as any).name?.toLowerCase() === 'root';

      if (!isRoot && !chat.participants.includes(userId)) {
        return res.status(403).json({ success: false, message: 'Not authorized' });
      }

      messagesCache.set(cacheKey, { data: chat.messages, timestamp: Date.now() });

      res.json({ success: true, data: chat.messages });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  },

  // Mark messages as read
  markAsRead: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user?.id;
      const { chatId } = req.params;

      // Validate inputs
      if (!userId) {
        return res.status(401).json({ success: false, message: 'User not authenticated' });
      }

      if (!chatId) {
        return res.status(400).json({ success: false, message: 'Chat ID is required' });
      }

      // Validate chatId format
      if (!mongoose.Types.ObjectId.isValid(chatId)) {
        return res.status(400).json({ success: false, message: 'Invalid chat ID format' });
      }

      // Find chat
      const chat = await Chat.findById(chatId);
      if (!chat) {
        return res.status(404).json({ success: false, message: 'Chat not found' });
      }

      // Check if user is authorized to mark messages as read
      const user = await User.findById(userId).populate('role');
      if (!user) {
        return res.status(404).json({ success: false, message: 'User not found' });
      }

      const isRoot = user?.role && (user.role as any).name?.toLowerCase() === 'root';
      
      if (!isRoot && !chat.participants.some((p: any) => p.toString() === userId)) {
        return res.status(403).json({ success: false, message: 'Not authorized to access this chat' });
      }

      // Mark messages as read (only messages not sent by current user)
      let updatedCount = 0;
      if (chat.messages && Array.isArray(chat.messages)) {
        chat.messages.forEach((msg: any) => {
          if (msg.sender && msg.sender.toString() !== userId && !msg.read) {
            msg.read = true;
            updatedCount++;
          }
        });
      }

      // Save only if there were updates
      if (updatedCount > 0) {
        await chat.save();
        // Clear cache only for participants of this chat
        const participantIds = chat.participants.map((p: any) => p.toString());
        clearChatCacheForChat(chatId, participantIds);
      }
      
      res.json({ 
        success: true, 
        message: updatedCount > 0 ? `${updatedCount} messages marked as read` : 'No messages to mark as read',
        updatedCount 
      });
    } catch (error: any) {
      logger.error('Error in markAsRead', {
        message: error?.message,
        chatId: req.params.chatId,
        userId: (req as any).user?.id
      });
      
      // Handle specific mongoose errors
      if (error.name === 'CastError') {
        return res.status(400).json({ 
          success: false, 
          message: 'Invalid chat ID format' 
        });
      }
      
      if (error.name === 'ValidationError') {
        return res.status(400).json({ 
          success: false, 
          message: 'Validation error',
          details: error.message 
        });
      }
      
      res.status(500).json({ 
        success: false, 
        message: 'Failed to mark messages as read',
        error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
      });
    }
  },

  // Get all users for chat
  getUsers: async (req: Request, res: Response) => {
    try {
      const userId = (req as any).user.id;
      const users = await User.find({ _id: { $ne: userId } })
        .populate('role')
        .select('name email')
        .limit(50);
      
      const filteredUsers = users.filter(user => {
        const isRoot = user.role && (user.role as any).name?.toLowerCase() === 'root';
        return !isRoot;
      });
      
      res.json({ success: true, data: filteredUsers });
    } catch (error: any) {
      res.status(500).json({ success: false, message: error.message });
    }
  }
};

export default chatController;
