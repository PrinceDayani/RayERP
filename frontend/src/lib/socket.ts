// path: frontend/src/lib/socket.ts
import io, { Socket } from "socket.io-client";
import { useEffect, useState } from "react";
import { checkServerHealth } from "../utils/socketHealth";
import { logServerStatus } from "../utils/serverStatus";
import { getSocketConfig, shouldEnableSocket, socketAuth } from "./socketConfig";

type SocketType = Socket;

import config from './config';

const API_URL = config.apiUrl;

// Global singleton
let socket: SocketType | null = null;
let isConnecting = false;

let pending: Promise<SocketType | null> | null = null;

// Initialize socket with safe singleton + reconnection.
// Callers arriving while the socket is still being created share that attempt.
export const initializeSocket = (token?: string): Promise<SocketType | null> => {
  pending ??= openSocket(token).finally(() => {
    pending = null;
  });
  return pending;
};

const openSocket = async (token?: string): Promise<SocketType | null> => {
  if (!API_URL) {
    console.warn("⚠️ NEXT_PUBLIC_API_URL environment variable is not set");
    return null;
  }

  // Check if sockets should be enabled
  if (!shouldEnableSocket()) {
    return null;
  }

  // Disable sockets in production on AWS App Runner
  if (process.env.NODE_ENV === 'production' && process.env.NEXT_PUBLIC_ENABLE_SOCKET === 'false') {
    return null;
  }

  if (socket && socket.connected) {
    return socket;
  }

  if (isConnecting) {
    return socket;
  }

  // Check server health before connecting (non-blocking)
  try {
    const serverHealthy = await checkServerHealth(API_URL);
    if (!serverHealthy) {
      console.warn("⚠️ Server health check failed, skipping socket connection");
      return null;
    }
  } catch (error) {
    console.warn("⚠️ Health check error, skipping socket connection");
    return null;
  }

  isConnecting = true;

  // Log server status for debugging
  await logServerStatus();

  // Disconnect existing socket if any
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
  }

  try {
    const config = getSocketConfig();
    
    // Safely get token from localStorage if not provided
    let authToken = token;
    if (!authToken && typeof window !== 'undefined') {
      authToken = localStorage.getItem('auth-token') || localStorage.getItem('auth-token') || undefined;
    }
    
    // Validate token before sending
    const validToken = authToken && 
                      typeof authToken === 'string' && 
                      authToken !== 'undefined' && 
                      authToken !== 'null' && 
                      authToken.trim() !== '' ? authToken : undefined;
    
    socket = io(API_URL, {
      auth: validToken ? (cb: (data: { token?: string }) => void) => {
        // Prefer the latest token on reconnect; fall back to the one this call was given
        socketAuth((fresh) => cb(fresh.token ? fresh : { token: validToken }));
      } : socketAuth,
      ...config,
      // In production, prefer polling to avoid WebSocket upgrade issues on AWS App Runner
      transports: process.env.NODE_ENV === 'production' ? ['polling'] : config.transports
    });
  } catch (error) {
    console.error('Failed to create socket instance:', error);
    isConnecting = false;
    return null;
  }

  socket.on("connect", () => {
    isConnecting = false;
  });

  socket.on("disconnect", (reason: string) => {
    console.warn("⚠️ Socket disconnected:", reason);
    isConnecting = false;
  });

  socket.on("connect_error", (err: Error) => {
    console.warn("⚠️ Socket connection error (this is normal if backend socket.io is not configured):", {
      message: err.message,
      type: err.name
    });
    isConnecting = false;
    
    // Auto-disconnect on repeated errors to prevent spam
    if (socket) {
      setTimeout(() => {
        if (socket && !socket.connected) {
          socket.removeAllListeners();
          socket.disconnect();
          socket = null;
        }
      }, 5000);
    }
  });

  socket.on("reconnect", (attemptNumber: number) => {
  });

  socket.on("reconnect_error", (err: Error) => {
    console.error("❌ Socket reconnection error:", {
      message: err.message,
      type: err.name,
      attempt: (socket as any)?.io?.engine?.upgradeTimeout
    });
  });

  socket.on("reconnect_failed", () => {
    console.error("❌ Socket reconnection failed - max attempts reached");
  });

  return socket;
};

// Disconnect socket safely
export const disconnectSocket = (): void => {
  if (socket) {
    socket.removeAllListeners();
    socket.disconnect();
    socket = null;
    isConnecting = false;
  }
};

// Get socket instance
export const getSocket = (): SocketType | null => socket;

// Hook for socket state
export const useSocket = (url?: string): SocketType | null => {
  const [socketInstance, setSocketInstance] = useState<SocketType | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let mounted = true;
    let newSocket: SocketType | null = null;

    const initSocket = async () => {
      try {
        const serverUrl = url || process.env.NEXT_PUBLIC_API_URL;
        
        // Validate URL before connecting
        const urlObj = new URL(serverUrl || 'http://localhost:5000');
        if (!['localhost', '127.0.0.1'].includes(urlObj.hostname) && process.env.NODE_ENV === 'development') {
          console.warn('Invalid socket URL in development:', serverUrl);
          return;
        }
        
        newSocket = io(serverUrl, {
          transports: ['polling', 'websocket'],
          withCredentials: true,
          autoConnect: true,
          reconnection: true,
          reconnectionAttempts: 3,
          reconnectionDelay: 1000,
          timeout: 10000,
          forceNew: false
        });

        newSocket.on('connect', () => {
          if (mounted) {
            setSocketInstance(newSocket);
          }
        });

        newSocket.on('connect_error', (error) => {
          if (mounted) {
            console.warn('⚠️ Socket connection failed:', error.message);
            setSocketInstance(null);
          }
        });

        newSocket.on('disconnect', (reason) => {
          if (mounted) {
            console.warn('⚠️ Socket disconnected:', reason);
            setSocketInstance(null);
          }
        });
      } catch (error) {
        if (mounted) {
          console.warn('Socket initialization failed:', error instanceof Error ? error.message : 'Unknown error');
          setSocketInstance(null);
        }
      }
    };

    initSocket();

    return () => {
      mounted = false;
      if (newSocket) {
        newSocket.removeAllListeners();
        newSocket.disconnect();
      }
      setSocketInstance(null);
    };
  }, [url]);

  return socketInstance;
};

export const useSocketWithStatus = (
  token?: string
): [SocketType | null, boolean, string | null] => {
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    
    const initSocket = async () => {
      const s = await initializeSocket(token);
      
      if (!mounted || !s) return;

      const onConnect = () => {
        setIsConnected(true);
        setError(null);
      };

      const onDisconnect = () => setIsConnected(false);

      const onError = (err: Error) => {
        if (mounted) {
          setIsConnected(false);
          setError(err.message || 'Connection error');
        }
      };

      s.on("connect", onConnect);
      s.on("disconnect", onDisconnect);
      s.on("connect_error", onError);

      setIsConnected(s.connected);
    };
    
    initSocket();

    return () => {
      mounted = false;
      if (socket) {
        socket.off("connect");
        socket.off("disconnect");
        socket.off("connect_error");
      }
    };
  }, [token]);

  return [socket, isConnected, error];
};

// Hook for listening to specific events
export const useSocketEvent = <T>(
  event: string,
  callback: (data: T) => void,
  deps: any[] = []
): void => {
  useEffect(() => {
    if (!socket) return;
    socket.on(event, callback);
    return () => {
      socket?.off(event, callback);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event, callback, ...deps]);
};

// Ping server
export const pingServer = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      resolve(false);
      return;
    }

    const timeout = setTimeout(() => {
      resolve(false);
    }, 5000);

    socket.emit("ping", "test", (response: string) => {
      clearTimeout(timeout);
      resolve(response === "pong");
    });
  });
};

// Generic event helpers
export const onSocketEvent = (event: string, cb: (data: any) => void) => {
  if (!socket) initializeSocket();
  socket?.on(event, cb);
  return () => socket?.off(event, cb);
};

export const emitSocketEvent = (event: string, data: any): boolean => {
  if (!socket || !socket.connected) {
    console.warn(`⚠️ Cannot emit ${event}: socket not connected`);
    return false;
  }
  socket.emit(event, data);
  return true;
};

// Join user room for targeted notifications
export const joinUserRoom = (userId: string): void => {
  if (socket && socket.connected && userId) {
    socket.emit("join-user-room", userId);
  }
};

// ---- Event Types (for ERP) ----
export interface OrderCreatedEvent {
  _id: string;
  orderNumber: string;
  customer: { _id: string; name: string };
  totalAmount: number;
  status: string;
  createdAt: string;
}

export interface OrderUpdatedEvent {
  _id: string;
  status: string;
  updatedAt: string;
}

export interface InventoryUpdatedEvent {
  productId: { _id: string; name: string; sku: string; price: number; category: string };
  quantity: number;
  status: string;
  _id: string;
  location: string;
}

export interface LowStockEvent {
  productId: { _id: string; name: string; sku: string };
  quantity: number;
  minimumStockLevel: number;
  reorderPoint: number;
}

export interface NotificationEvent {
  id: string;
  type: string;
  message: string;
  timestamp: string;
  read: boolean;
  link?: string;
}

export interface RealTimeMetrics {
  activeUsers: number;
  totalRevenue: number;
  ordersToday: number;
  systemLoad: number;
  lastUpdated: string;
}
