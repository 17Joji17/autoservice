import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';

import type { Role } from '../../api/auth';
import { roleInfo, useAuth } from '../../context/AuthContext';
import Card from '../ui/Card';

type RequireRoleProps = {
  allowedRoles?: Role[];
  children: ReactNode;
};

export default function RequireRole({ allowedRoles, children }: RequireRoleProps) {
  const { user, restoring, restoreError, retryRestore, logout } = useAuth();
  const location = useLocation();

  if (restoring) return <p role="status">Проверяем сеанс…</p>;
  if (restoreError) {
    return (
      <Card>
        <p role="alert">{restoreError}</p>
        <button type="button" onClick={retryRestore}>
          Повторить проверку
        </button>{' '}
        <button type="button" onClick={logout}>
          Войти заново
        </button>
      </Card>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const { label, homePath } = roleInfo[user.role];
    return (
      <Card>
        <h1>Доступ к странице ограничен</h1>
        <p>Вашей роли «{label}» этот кабинет недоступен.</p>
        <Link to={homePath}>Перейти в свой кабинет</Link>
      </Card>
    );
  }

  return <>{children}</>;
}
