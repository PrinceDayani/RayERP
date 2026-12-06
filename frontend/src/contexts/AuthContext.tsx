import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io } from 'socket.io-client';
import type { Socket } from 'socket.io-client';
import { hasPermission as checkPermission, type User as PermissionUser } from '@/lib/permissions';
import { refreshAccessToken } from '@/lib/api/api';
import { socketAuth } from '@/lib/socketConfig';

export enum UserRole {
  ROOT = 'Root',
  SUPER_ADMIN = 'Super Admin',
  ADMIN = 'Admin',
  MANAGER = 'Manager',
  EMPLOYEE = 'Employee',
  NORMAL = 'Normal'
}

export interface Role {
  _id: string;
  name: string;
  description?: string;
  permissions: string[];
  level: number;
  isDefault: boolean;
  isActive: boolean;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  role: Role;
  permissions?: string[];
  /** Role plus department permissions, as the API enforces them; ['*'] for Root and wildcard roles. */
  effectivePermissions?: string[];
  roles?: Role[];
  createdAt: string;
  updatedAt: string;
}

// Device-level choices that are not tied to who is signed in.
const DEVICE_STORAGE_KEYS = new Set(['theme', 'rayerp-ui-theme']);

// Everything else the app stores is per-user (tokens, cached user, drafts, saved
// filters, preference caches) and must not be readable by the next person.
const clearUserStorage = () => {
  Object.keys(localStorage)
    .filter((key) => !DEVICE_STORAGE_KEYS.has(key))
    .forEach((key) => localStorage.removeItem(key));
  sessionStorage.clear();
};

export interface LoginResult {
  success: boolean;
  /** Password accepted, but the account needs a second factor before a session is issued. */
  requiresTwoFactor?: boolean;
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (email: string, password: string) => Promise<LoginResult>;
  loginWithPhone: (firebaseIdToken: string) => Promise<boolean>;
  loginWithEmailCode: (phone: string, code: string) => Promise<boolean>;
  verifyTwoFactor: (input: { code?: string; recoveryCode?: string }) => Promise<boolean>;
  cancelTwoFactor: () => void;
  awaitingTwoFactor: boolean;
  logout: () => void;
  register: (name: string, email: string, password: string) => Promise<boolean>;
  error: string | null;
  isLoading: boolean;
  loading: boolean;
  isAuthenticated: boolean;
  hasMinimumLevel: (requiredLevel: number) => boolean;
  hasRole: (roleName: string) => boolean;
  hasPermission: (permission: string) => boolean;
  updateUserRole: (newRole: Role) => void;
  checkAuth: () => Promise<boolean>;
  backendAvailable: boolean;
  roles: Role[];
  fetchRoles: (authToken?: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const API_URL = process.env.NEXT_PUBLIC_API_URL  || process.env.BACKEND_URL;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  // Interim two-factor token. Kept in a ref so it never reaches storage and is
  // discarded when the tab closes.
  const mfaTokenRef = useRef<string | null>(null);
  const [awaitingTwoFactor, setAwaitingTwoFactor] = useState(false);
  const [backendAvailable, setBackendAvailable] = useState(true);
  const [roles, setRoles] = useState<Role[]>([]);

  useEffect(() => {
    const savedToken = localStorage.getItem('auth-token');
    if (savedToken) {
      setToken(savedToken);
      getCurrentUser(savedToken);
      fetchRoles(savedToken);
    } else {
      setInitialLoading(false);
    }
  }, []);

  // Socket connection and roleUpdated listener
  useEffect(() => {
    let socket: Socket | null = null;
    
    if (isAuthenticated && token && user) {
      try {
        socket = io(API_URL, {
          auth: socketAuth,
          forceNew: true,
          transports: ['polling', 'websocket'],
          timeout: 10000,
          reconnection: true,
          reconnectionAttempts: 5,
          reconnectionDelay: 1000,
          upgrade: true
        });
        
        socket.on('connect', () => {
          socket?.emit('authenticate', token);
        });
        
        socket.on('roleUpdated', (data: { userId: string; newRole: Role }) => {
          if (data.userId === user._id) {
            updateUserRole(data.newRole);
            // Effective permissions depend on the role, so reload them from the API
            getCurrentUser(token);
          }
        });
        
        socket.on('connect_error', (error) => {
          // Silently handle socket errors
        });
        
        socket.on('disconnect', (reason) => {
        });
      } catch (error) {
        console.warn('Socket initialization failed:', error);
      }
    }
    
    return () => {
      if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
      }
    };
  }, [isAuthenticated, token, user?._id]);

  // Renew the 15-minute access token before it lapses while signed in. Many screens call
  // fetch with the token from localStorage directly, so they stay signed in as well.
  useEffect(() => {
    if (!isAuthenticated) return;
    const id = setInterval(async () => {
      const fresh = await refreshAccessToken();
      if (fresh) setToken(fresh);
    }, 12 * 60 * 1000);
    return () => clearInterval(id);
  }, [isAuthenticated]);

  const getCurrentUser = async (authToken: string, retried = false) => {
    try {
      // Add timeout and better error handling
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

      const response = await fetch(`${API_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${authToken}`,
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setUser(data.user);
          setIsAuthenticated(true);
          // Fetch roles after getting user
          await fetchRoles(authToken);
        } else {
          // Invalid response format
          localStorage.removeItem('auth-token');
          setToken(null);
          setIsAuthenticated(false);
        }
      } else {
        // An expired access token is renewed from the refresh cookie before giving up
        const fresh = response.status === 401 && !retried ? await refreshAccessToken() : null;
        if (fresh) {
          setToken(fresh);
          return getCurrentUser(fresh, true);
        }
        localStorage.removeItem('auth-token');
        setToken(null);
        setIsAuthenticated(false);
      }
    } catch (err: any) {
      console.error('Error getting current user:', err);
      
      // Handle specific error types
      if (err.name === 'AbortError') {
        console.error('Request timed out - backend server may not be running');
        setBackendAvailable(false);
        setError('Connection timeout. Please check if the backend server is running.');
      } else if (err.message === 'Failed to fetch') {
        console.error('Network error - check if backend server is running on', API_URL);
        setBackendAvailable(false);
        setError(`Cannot connect to backend server at ${API_URL}. Please ensure the server is running.`);
      } else {
        setBackendAvailable(true);
      }
      
      // Clear auth state on any error
      localStorage.removeItem('auth-token');
      setToken(null);
      setIsAuthenticated(false);
    } finally {
      setInitialLoading(false);
    }
  };

  /** Establishes the session from a successful login or 2FA verification response. */
  const establishSession = async (data: any): Promise<boolean> => {
    setUser(data.user);
    setToken(data.token);
    setIsAuthenticated(true);
    localStorage.setItem('auth-token', data.token);

    // The login response carries only the role; /auth/me adds the effective
    // (role plus department) permissions, and fetches roles too.
    await getCurrentUser(data.token);

    // Log login activity
    try {
      const { logActivity } = await import('@/lib/activityLogger');
      await logActivity({
        action: 'login',
        resource: 'auth',
        details: `User ${data.user.email} logged in successfully`,
        status: 'success'
      });
    } catch (error) {
      console.error('Failed to log login activity:', error);
    }

    return true;
  };

  const login = async (email: string, password: string): Promise<LoginResult> => {
    setError(null);
    setIsLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        body: JSON.stringify({ email, password })
      });

      const data = await response.json();

      // The password was correct but the account has a second factor. Hold the
      // short-lived token in memory only - it must not outlive the tab.
      if (response.ok && data.requiresTwoFactor) {
        mfaTokenRef.current = data.mfaToken;
        setAwaitingTwoFactor(true);
        return { success: false, requiresTwoFactor: true };
      }

      if (response.ok && data.success) {
        await establishSession(data);
        return { success: true };
      }

      setError(data.message || 'Login failed');
      return { success: false };
    } catch (err: any) {
      setError(err.message || 'Network error occurred');
      return { success: false };
    } finally {
      setIsLoading(false);
    }
  };

  /** Second login step: exchanges the interim token plus a code for a session. */
  const verifyTwoFactor = async ({ code, recoveryCode }: { code?: string; recoveryCode?: string }): Promise<boolean> => {
    setError(null);
    setIsLoading(true);

    try {
      if (!mfaTokenRef.current) {
        setError('Your verification window expired. Please sign in again.');
        setAwaitingTwoFactor(false);
        return false;
      }

      const response = await fetch(`${API_URL}/api/auth/2fa/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ mfaToken: mfaTokenRef.current, code, recoveryCode })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        mfaTokenRef.current = null;
        setAwaitingTwoFactor(false);
        await establishSession(data);
        return true;
      }

      // A dead or expired interim token means starting over from the password.
      if (data.code === 'MFA_TOKEN_INVALID') {
        mfaTokenRef.current = null;
        setAwaitingTwoFactor(false);
      }

      setError(data.message || 'Verification failed');
      return false;
    } catch (err: any) {
      setError(err.message || 'Network error occurred');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  // Phone + OTP sign-in (SMS via Firebase, or an emailed code). A verified phone skips the
  // authenticator step, so the response is always a full session.
  const signInWithOtp = async (path: string, body: Record<string, string>): Promise<boolean> => {
    setError(null);
    setIsLoading(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body)
      });

      const data = await response.json();
      if (response.ok && data.success) return await establishSession(data);

      setError(data.message || 'Login failed');
      return false;
    } catch (err: any) {
      setError(err.message || 'Network error occurred');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const loginWithPhone = (firebaseIdToken: string) => signInWithOtp('login/phone', { idToken: firebaseIdToken });
  const loginWithEmailCode = (phone: string, code: string) => signInWithOtp('otp/email/verify', { phone, code });
  const cancelTwoFactor = () => {
    mfaTokenRef.current = null;
    setAwaitingTwoFactor(false);
    setError(null);
  };

  const fetchRoles = async (authToken?: string) => {
    try {
      const tokenToUse = authToken || token || localStorage.getItem('auth-token');
      if (!tokenToUse) return;

      const response = await fetch(`${API_URL}/api/rbac/roles`, {
        headers: {
          'Authorization': `Bearer ${tokenToUse}`,
          'Content-Type': 'application/json'
        },
        credentials: 'include'
      });

      if (response.ok) {
        const data = await response.json();
        setRoles(data);
      }
    } catch (err) {
      console.error('Error fetching roles:', err);
    }
  };

  const register = async (name: string, email: string, password: string): Promise<boolean> => {
    setError(null);
    setIsLoading(true);
    
    try {
      // Self-registration always lands in the approval queue; the server assigns
      // the Pending role and ignores any client-supplied role.
      const response = await fetch(`${API_URL}/api/auth/signup`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        body: JSON.stringify({ name, email, password })
      });

      const data = await response.json();

      if (response.ok && data.success) {
        return true;
      } else {
        setError(data.message || 'Registration failed');
        return false;
      }
    } catch (err: any) {
      setError(err.message || 'Network error occurred');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    try {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: 'POST',
        headers: token ? { 'Authorization': `Bearer ${token}` } : undefined,
        credentials: 'include'
      });
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      // Log logout activity before clearing state
      if (user) {
        try {
          const { logActivity } = await import('@/lib/activityLogger');
          await logActivity({
            action: 'logout',
            resource: 'auth',
            details: `User ${user.email} logged out`,
            status: 'success'
          });
        } catch (error) {
          console.error('Failed to log logout activity:', error);
        }
      }
      
      setUser(null);
      setToken(null);
      setIsAuthenticated(false);
      clearUserStorage();

      // CSRF tokens are bound to the user server-side, so a cached one must not
      // survive into the next sign-in. Any half-finished 2FA challenge goes too.
      mfaTokenRef.current = null;
      setAwaitingTwoFactor(false);

      // Cached query data is per-user (project lists, stats); the next person to
      // sign in on this browser must not be shown it.
      queryClient.clear();

      const { resetCsrfToken } = await import('@/lib/api/csrf');
      resetCsrfToken();
    }
  };

  const hasMinimumLevel = (requiredLevel: number): boolean => {
    if (!user || !user.role) return false;
    return user.role.level >= requiredLevel;
  };

  const hasRole = (roleName: string): boolean => {
    if (!user || !user.role) return false;
    return user.role.name === roleName;
  };

  // Delegates to the shared helper so this and the sidebar cannot disagree:
  // they were two separate implementations, and the sidebar's ignored the '*'
  // wildcard and role level entirely.
  const hasPermission = (permission: string): boolean =>
    checkPermission(user as unknown as PermissionUser, permission);

  const updateUserRole = (newRole: Role) => {
    if (user) {
      setUser({ ...user, role: newRole });
    }
  };

  const checkAuth = async (retried = false): Promise<boolean> => {
    const savedToken = localStorage.getItem('auth-token');
    if (!savedToken) return false;
    
    try {
      // Add timeout for checkAuth as well
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000); // 5 second timeout

      const response = await fetch(`${API_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${savedToken}`,
          'Content-Type': 'application/json'
        },
        credentials: 'include',
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          setUser(data.user);
          setToken(savedToken);
          setIsAuthenticated(true);
          return true;
        }
      }

      // An expired access token is renewed from the refresh cookie before giving up
      if (response.status === 401 && !retried && (await refreshAccessToken())) {
        return checkAuth(true);
      }

      localStorage.removeItem('auth-token');
      setToken(null);
      setIsAuthenticated(false);
      return false;
    } catch (err: any) {
      console.error('Auth check failed:', err);
      
      // Handle specific error types
      if (err.name === 'AbortError') {
        console.error('Auth check timed out');
      } else if (err.message === 'Failed to fetch') {
        console.error('Network error during auth check');
      }
      
      localStorage.removeItem('auth-token');
      setToken(null);
      setIsAuthenticated(false);
      return false;
    }
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      token,
      login,
      loginWithPhone,
      loginWithEmailCode,
      verifyTwoFactor,
      cancelTwoFactor,
      awaitingTwoFactor,
      logout,
      register, 
      error, 
      isLoading,
      loading: initialLoading || isLoading,
      isAuthenticated,
      hasMinimumLevel,
      hasRole,
      hasPermission,
      updateUserRole,
      checkAuth,
      backendAvailable,
      roles,
      fetchRoles
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
