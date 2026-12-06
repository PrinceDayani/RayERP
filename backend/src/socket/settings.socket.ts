import { Socket } from "socket.io";

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

export const setupSettingsHandlers = (socket: AuthenticatedSocket) => {
  // Synced to the same user's other open sessions only; a client must not push
  // settings to other users.
  socket.on("settings:updated", (data) => {
    socket.to(`user-${socket.userId}`).emit("settings:synced", {
      ...data,
      socketId: socket.id,
      timestamp: new Date().toISOString()
    });
  });

  socket.on("settings:force_sync", (data) => {
    socket.emit("settings:synced", {
      ...data,
      forced: true,
      timestamp: new Date().toISOString()
    });
  });
};
