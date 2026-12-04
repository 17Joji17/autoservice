import { createContext, useContext } from 'react';
import type { Credentials, ProfileInput, Role, User } from '../api/auth';

export const roleInfo: Record<Role, { label: string; homePath: string }> = {
  client: { label: 'Клиент', homePath: '/client' },
  master: { label: 'Мастер-приёмщик', homePath: '/master' },
  mechanic: { label: 'Механик', homePath: '/mechanic' },
  admin: { label: 'Администратор', homePath: '/admin' },
  manager: { label: 'Руководитель', homePath: '/reports' },
};

type AuthContextValue = {
  user: User | null;
  restoring: boolean;
  restoreError: string;
  expired: boolean;
  retryRestore: () => void;
  login: (credentials: Credentials) => Promise<void>;
  logout: () => void;
  updateProfile: (profile: ProfileInput) => Promise<void>;
  withAuth: <T>(request: (token: string) => Promise<T>) => Promise<T>;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth должен вызываться внутри AuthProvider');
  return auth;
}
