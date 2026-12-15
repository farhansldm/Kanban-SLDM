/**
 * SLDM Kanban — Workspace Session & Role Context (Pure React.js)
 *
 * Bootstraps authenticated user state from `GET /api/me`, tracks server-issued
 * CSRF tokens, and immediately locks the UI if a session expires or an Admin
 * deactivates the user's account.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { PERSON_ROLES } from '../../shared/constants.js';
import {
  authApi,
  onSessionInvalidated,
  setClientCsrfToken,
} from '../lib/api-client.js';

const SessionContext = createContext(null);

export function SessionProvider({ children, onAuthRevoked }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [sessionNotice, setSessionNotice] = useState(null);

  const refreshSession = useCallback(async () => {
    try {
      const data = await authApi.getMe();
      if (data && data.authenticated && data.user) {
        setClientCsrfToken(data.csrfToken || null);
        setUser(data.user);
        setSessionNotice(null);
        return data.user;
      }
      setClientCsrfToken(null);
      setUser(null);
      return null;
    } catch {
      setClientCsrfToken(null);
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  useEffect(() => {
    return onSessionInvalidated((apiErr) => {
      setClientCsrfToken(null);
      setUser(null);
      setSessionNotice(apiErr.message || 'Your session has ended. Please sign in again.');
      if (typeof onAuthRevoked === 'function') {
        onAuthRevoked(apiErr);
      }
    });
  }, [onAuthRevoked]);

  const loginWithDevAccount = useCallback(async (email, displayName) => {
    const data = await authApi.devLogin(email, displayName);
    setClientCsrfToken(data.csrfToken || null);
    setUser(data.user);
    setSessionNotice(null);
    return data.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch (error) {
      if (error.httpStatus !== 401) throw error;
    }
    setClientCsrfToken(null);
    setUser(null);
  }, []);

  const clearSessionNotice = useCallback(() => {
    setSessionNotice(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      isAdmin: Boolean(user && user.role === PERSON_ROLES.ADMIN),
      sessionNotice,
      clearSessionNotice,
      refreshSession,
      loginWithDevAccount,
      logout,
    }),
    [
      user,
      isLoading,
      sessionNotice,
      clearSessionNotice,
      refreshSession,
      loginWithDevAccount,
      logout,
    ]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession() must be used inside <SessionProvider>');
  }
  return ctx;
}
