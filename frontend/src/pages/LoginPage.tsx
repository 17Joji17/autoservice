import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { apiErrorMessage } from '../api/client';
import { roleInfo, useAuth } from '../context/AuthContext';

import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card from '../components/ui/Card';

import { loginSchema, type LoginFormData } from '../features/auth/loginSchema';

function LoginPage() {
  const { user, login, restoring, expired } = useAuth();
  const { state } = useLocation();
  const [message, setMessage] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
    mode: 'onSubmit',
    defaultValues: { email: typeof state?.email === 'string' ? state.email : '' },
  });

  if (restoring) return <p role="status">Проверяем сеанс…</p>;
  if (user) {
    const { homePath } = roleInfo[user.role];
    const from = state?.from;
    const canReturn =
      from === '/profile' ||
      (user.role === 'admin' && from === '/master') ||
      (user.role === 'client' && from === '/client?section=appointments&new=1');
    return <Navigate to={canReturn ? from : homePath} replace />;
  }

  async function onSubmit(data: LoginFormData) {
    setMessage('');
    try {
      await login(data);
    } catch (error) {
      setMessage(apiErrorMessage(error));
    }
  }

  return (
    <div className="login-page">
      <Card>
        <h1>Вход в систему</h1>

        <p className="login-description">Введите данные вашей учётной записи</p>

        {expired && <p role="status">Сеанс завершён. Войдите снова.</p>}
        {state?.registered === true && (
          <p role="status">Аккаунт создан. Войдите, чтобы продолжить.</p>
        )}

        <form
          noValidate
          onChange={() => setMessage('')}
          onSubmit={handleSubmit(onSubmit, () => setMessage(''))}
          className="login-form"
        >
          <Input
            label="Электронная почта"
            type="email"
            placeholder="example@mail.ru"
            autoComplete="username"
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Пароль"
            type="password"
            placeholder="Введите пароль"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password')}
          />

          <Button type="submit" loading={isSubmitting}>
            Войти
          </Button>

          {message && (
            <p className="form-message" role="alert">
              {message}
            </p>
          )}
        </form>

        <p className="auth-footer">
          Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
        </p>
      </Card>
    </div>
  );
}

export default LoginPage;
