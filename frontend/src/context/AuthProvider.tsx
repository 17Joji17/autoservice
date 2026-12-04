import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { authApi } from '../api/auth';
import type { Credentials, ProfileInput, User } from '../api/auth';
import { ApiError, apiErrorMessage } from '../api/client';
import { AuthContext } from './AuthContext';

const storageKey = 'autoservice-access-token';

function readToken() {
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function persistToken(token: string | null) {
  try {
    if (token) sessionStorage.setItem(storageKey, token);
    else sessionStorage.removeItem(storageKey);
  } catch {
    // Сеанс доступен в памяти до перезагрузки страницы.
  }
}

function tokenExpiresAt(token: string): number | null {
  try {
    const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

export default function AuthProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient();
  const [token, setToken] = useState(readToken);
  const currentToken = useRef(token);
  const [user, setUser] = useState<User | null>(null);
  const [restoreError, setRestoreError] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [expired, setExpired] = useState(false);
  const restoring = Boolean(token && !user && !restoreError);

  const saveToken = useCallback((nextToken: string | null) => {
    currentToken.current = nextToken;
    persistToken(nextToken);
    setToken(nextToken);
  }, []);

  const clearSession = useCallback(
    (sessionExpired: boolean) => {
      cache.clear();
      saveToken(null);
      setUser(null);
      setRestoreError('');
      setExpired(sessionExpired);
    },
    [saveToken, cache],
  );

  const needsProfile = Boolean(token && !user);
  useEffect(() => {
    if (!token || !needsProfile) return;
    const controller = new AbortController();
    authApi.getProfile(token, controller.signal).then(
      (profile) => {
        if (!controller.signal.aborted && currentToken.current === token) setUser(profile);
      },
      (error: unknown) => {
        if (controller.signal.aborted || currentToken.current !== token) return;
        if (error instanceof ApiError && error.status === 401) clearSession(true);
        else setRestoreError(apiErrorMessage(error));
      },
    );
    return () => controller.abort();
  }, [token, needsProfile, restoreAttempt, clearSession]);

  useEffect(() => {
    if (!token) return;
    const expiresAt = tokenExpiresAt(token);
    const checkExpiry = () => {
      if (currentToken.current === token && expiresAt !== null && Date.now() >= expiresAt) {
        clearSession(true);
      }
    };
    checkExpiry();
    const timer =
      expiresAt === null
        ? undefined
        : window.setTimeout(checkExpiry, Math.max(expiresAt - Date.now(), 0));
    window.addEventListener('focus', checkExpiry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', checkExpiry);
    };
  }, [token, clearSession]);

  async function login(credentials: Credentials) {
    const session = await authApi.login(credentials);
    saveToken(session.accessToken);
    setUser(session.user);
    setRestoreError('');
    setExpired(false);
  }

  const withAuth = useCallback(
    async <T,>(request: (accessToken: string) => Promise<T>): Promise<T> => {
      if (!token || currentToken.current !== token) {
        throw new ApiError(401, 'unauthorized', 'Сеанс завершён.');
      }
      try {
        return await request(token);
      } catch (error) {
        if (currentToken.current === token && error instanceof ApiError && error.status === 401) {
          clearSession(true);
        }
        throw error;
      }
    },
    [token, clearSession],
  );

  async function updateProfile(profile: ProfileInput) {
    const updatedUser = await withAuth((accessToken) =>
      authApi.updateProfile(accessToken, profile),
    );
    if (currentToken.current === token) setUser(updatedUser);
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        restoring,
        restoreError,
        expired,
        retryRestore: () => {
          setRestoreError('');
          setRestoreAttempt((attempt) => attempt + 1);
        },
        login,
        logout: () => clearSession(false),
        updateProfile,
        withAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
