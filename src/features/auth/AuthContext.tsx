import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AuthUser,
  bootstrapAdminAccount,
  fetchMe,
  loginAdminPasscode,
  loginUser,
  logoutUser,
  registerUser,
} from '../../lib/api';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  needsAdminBootstrap: boolean;
  passcodeEnabled: boolean;
  refreshSession: () => Promise<AuthUser | null>;
  login: (email: string, password: string) => Promise<AuthUser>;
  register: (name: string, email: string, password: string) => Promise<AuthUser>;
  logout: () => Promise<void>;
  bootstrapAdmin: (name: string, email: string, password: string) => Promise<AuthUser>;
  loginWithPasscode: (passcode: string) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsAdminBootstrap, setNeedsAdminBootstrap] = useState(false);
  const [passcodeEnabled, setPasscodeEnabled] = useState(false);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetchMe();
      setUser(res.user);
      setNeedsAdminBootstrap(res.needsAdminBootstrap);
      setPasscodeEnabled(res.passcodeEnabled);
      return res.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await loginUser({ email, password });
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const res = await registerUser({ name, email, password });
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    setUser(null);
    await refreshSession();
  }, [refreshSession]);

  const bootstrapAdmin = useCallback(async (name: string, email: string, password: string) => {
    const res = await bootstrapAdminAccount({ name, email, password });
    setUser(res.user);
    setNeedsAdminBootstrap(false);
    return res.user;
  }, []);

  const loginWithPasscode = useCallback(async (passcode: string) => {
    const res = await loginAdminPasscode(passcode);
    setUser(res.user);
    return res.user;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        needsAdminBootstrap,
        passcodeEnabled,
        refreshSession,
        login,
        register,
        logout,
        bootstrapAdmin,
        loginWithPasscode,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
