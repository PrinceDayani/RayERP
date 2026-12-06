import { io } from "../server";
import { logger } from "./logger";
import { ADMIN_ROOM } from "../socket/auth.socket";

// Emit to every signed-in client. Only for data any user may read; send records
// to a user room or the admin room instead.
export const emitToAll = (event: string, data: any): void => {
  try {
    io.emit(event, data);
    logger.info(`📡 Emitted ${event} to all clients`);
  } catch (error) {
    logger.error(`Failed to emit ${event}:`, error);
  }
};

// Emit to specific user room
export const emitToUser = (userId: string, event: string, data: any): void => {
  try {
    io.to(`user-${userId}`).emit(event, data);
    logger.info(`📡 Emitted ${event} to user ${userId}`);
  } catch (error) {
    logger.error(`Failed to emit ${event} to user ${userId}:`, error);
  }
};

// Emit to specific room
export const emitToRoom = (room: string, event: string, data: any): void => {
  try {
    io.to(room).emit(event, data);
    logger.info(`📡 Emitted ${event} to room ${room}`);
  } catch (error) {
    logger.error(`Failed to emit ${event} to room ${room}:`, error);
  }
};

// Get connected clients count
export const getConnectedClientsCount = (): number => {
  try {
    return io.engine.clientsCount;
  } catch (error) {
    logger.error("Failed to get clients count:", error);
    return 0;
  }
};

// ERP-specific event emitters: commercial records, administrators only
export const emitOrderCreated = (orderData: any): void => {
  emitToRoom(ADMIN_ROOM, "order:created", orderData);
};

export const emitOrderUpdated = (orderData: any): void => {
  emitToRoom(ADMIN_ROOM, "order:updated", orderData);
};

export const emitInventoryUpdated = (inventoryData: any): void => {
  emitToRoom(ADMIN_ROOM, "inventory:updated", inventoryData);
};

export const emitLowStockAlert = (stockData: any): void => {
  emitToRoom(ADMIN_ROOM, "inventory:low-stock", stockData);
};

export const emitNotification = (userId: string, notification: any): void => {
  emitToUser(userId, "notification", notification);
};