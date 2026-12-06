// Socket configuration utility
export const getSocketConfig = () => {
  const isDevelopment = process.env.NODE_ENV === 'development';
  
  return {
    transports: ['polling', 'websocket'],
    reconnection: true,
    reconnectionAttempts: 3,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 5000,
    upgrade: true,
    autoConnect: true,
    withCredentials: true,
    forceNew: false
  };
};

// Check if socket should be enabled
export const shouldEnableSocket = (): boolean => {
  // Disable socket in development if there are persistent connection issues
  if (process.env.NODE_ENV === 'development') {
    // You can set this environment variable to disable sockets in dev
    return process.env.NEXT_PUBLIC_ENABLE_SOCKET !== 'false';
  }

  return true;
};

// Handshake auth for socket.io. The server refuses connections without an access token.
// Passed as a callback so every (re)connect reads the current token: the 15-minute
// access token is refreshed in localStorage, and a token captured once would go stale.
export const socketAuth = (cb: (data: { token?: string }) => void) => {
  const token = typeof window !== 'undefined' ? localStorage.getItem('auth-token') : null;
  cb(token && token !== 'undefined' && token !== 'null' ? { token } : {});
};
