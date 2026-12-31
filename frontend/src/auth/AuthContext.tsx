import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiError, apiFetch } from '../api/client';

export interface AuthUser {
  id: string;
  username: string;
  role: 'USER' | 'ADMIN';
}

export interface LoginResult {
  requiresPassword: boolean;
  user?: AuthUser;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (username: string, password?: string) => Promise<LoginResult>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    apiFetch<{ user: AuthUser }>('/auth/me')
      .then((res) => {
        if (active) setUser(res.user);
      })
      .catch((err) => {
        if (active && err instanceof ApiError && err.status === 401) {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = async (username: string, password?: string): Promise<LoginResult> => {
    const res = await apiFetch<{ requiresPassword?: boolean; user?: AuthUser }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        username,
        ...(password !== undefined ? { password } : {}),
      }),
    });
    if (res.requiresPassword) {
      return { requiresPassword: true };
    }
    if (res.user) {
      setUser(res.user);
    }
    return { requiresPassword: false, user: res.user };
  };

  const logout = async () => {
    await apiFetch<{ ok: boolean }>('/auth/logout', { method: 'POST' });
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
