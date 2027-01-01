'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api';
import type { Role, User } from './types';

export type { Role };

/** What the server asks for after the password: a code, or first setting up an authenticator app. */
export type SecondStep =
  | { step: 'code'; account: string }
  | { step: 'setup'; account: string; entry: string; secret: string; qrCode: string };

interface RoleState {
  user: User | null;
  role: Role | null;
  userName: string;
  userEmail: string;
  isAuthenticated: boolean;
  /** False until we know whether somebody is signed in. */
  ready: boolean;
  login: (email: string, password: string) => Promise<SecondStep>;
  registerUser: (data: { name: string; email: string; password: string; role: Role; phone?: string }) => Promise<SecondStep>;
  verifyCode: (code: string) => Promise<User>;
  refreshUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const RoleContext = createContext<RoleState | null>(null);

export function RoleProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refreshUser = useCallback(async () => {
    setUser(await api<User>('/api/auth/me').catch(() => null));
    setReady(true);
  }, []);

  useEffect(() => { refreshUser(); }, [refreshUser]);

  const login = useCallback((email: string, password: string) => api<SecondStep>('/api/auth/login', 'POST', { email, password }), []);
  const registerUser = useCallback((data: object) => api<SecondStep>('/api/auth/register', 'POST', data), []);
  const verifyCode = useCallback(async (code: string) => {
    const signedIn = await api<User>('/api/auth/verify', 'POST', { code });
    setUser(signedIn);
    return signedIn;
  }, []);
  const logout = useCallback(async () => {
    await api('/api/auth/logout', 'POST').catch(() => {});
    window.location.href = '/';
  }, []);

  return (
    <RoleContext.Provider
      value={{
        user, role: user?.role ?? null, userName: user?.name ?? '', userEmail: user?.email ?? '',
        isAuthenticated: !!user, ready, login, registerUser, verifyCode, refreshUser, logout,
      }}
    >
      {children}
    </RoleContext.Provider>
  );
}

export function useRole() {
  const context = useContext(RoleContext);
  if (!context) throw new Error('useRole must be used within RoleProvider');
  return context;
}

export const homeFor = (role: Role) =>
  ({ garage: '/garage/requests', mechanic: '/mechanic/workload', admin: '/admin/users', customer: '/dashboard' })[role];
