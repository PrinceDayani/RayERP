import { Socket, Server as SocketServer } from "socket.io";

interface AuthenticatedSocket extends Socket {
  userId?: string;
}

// Topic names only. The prefix keeps these rooms apart from user, chat and admin rooms.
const REALTIME_TYPE = /^[A-Za-z0-9_:-]{1,40}$/;
const MAX_REALTIME_TYPES = 20;

export const setupRealtimeHandlers = (socket: AuthenticatedSocket, io: SocketServer) => {
  socket.on("subscribe_realtime", (data) => {
    const requested: unknown[] = Array.isArray(data?.types) ? data.types : [];
    const types = requested
      .filter((type): type is string => typeof type === 'string' && REALTIME_TYPE.test(type))
      .slice(0, MAX_REALTIME_TYPES);

    types.forEach(type => {
      socket.join(`realtime_${type}`);
    });

    socket.emit("realtime_subscribed", {
      types,
      timestamp: new Date().toISOString()
    });
  });
};

export const startRealTimeUpdates = (socket: AuthenticatedSocket, userId: string, io: SocketServer) => {
  const updateInterval = setInterval(() => {
    socket.emit("system_stats", {
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: process.memoryUsage(),
      connections: io.engine.clientsCount
    });
  }, 30000);

  socket.on("disconnect", () => {
    clearInterval(updateInterval);
  });
};
