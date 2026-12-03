import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { authApi } from '../api/auth';
import { apiErrorMessage } from '../api/client';
import { roleInfo, useAuth } from '../context/AuthContext';

import Button from '../components/ui/Button';
import Input from '../components/ui/Input';
import Card from '../components/ui/Card';

import AvatarPhotoField from '../features/auth/AvatarPhotoField';
import { registerSchema, type RegisterFormData } from '../features/auth/registerSchema';

function RegisterPage() {
  const { user, restoring } = useAuth();
  const navigate = useNavigate();
  const [message, setMessage] = useState('');

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormData>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
  });

  const profileName = useWatch({ control, name: 'name', defaultValue: '' });

  if (restoring) return <p role="status">Проверяем сеанс…</p>;
  if (user) return <Navigate to={roleInfo[user.role].homePath} replace />;

  async function onSubmit({ name, email, phone, password }: RegisterFormData) {
    setMessage('');
    try {
      const account = await authApi.register({ name, email, phone, password });
      navigate('/login', { replace: true, state: { email: account.email, registered: true } });
    } catch (error) {
      setMessage(apiErrorMessage(error));
    }
  }

  return (
    <div className="register-page">
      <Card>
        <h1>Регистрация</h1>

        <p className="login-description">
          Создайте учётную запись для записи автомобиля на обслуживание
        </p>

        <form
          noValidate
          onChange={() => setMessage('')}
          onSubmit={handleSubmit(onSubmit, () => setMessage(''))}
          className="login-form"
        >
          <Input
            label="Имя"
            placeholder="Введите имя"
            autoComplete="name"
            error={errors.name?.message}
            {...register('name')}
          />

          <Input
            label="Телефон"
            type="tel"
            placeholder="+7 999 123-45-67"
            autoComplete="tel"
            error={errors.phone?.message}
            {...register('phone')}
          />

          <Input
            label="Электронная почта"
            type="email"
            placeholder="example@mail.ru"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Пароль"
            hint="Не менее 8 символов (кодовых точек Unicode) и не более 72 байт UTF-8. Например, A занимает 1 байт, а Я — 2."
            type="password"
            placeholder="Придумайте пароль"
            autoComplete="new-password"
            error={errors.password?.message}
            {...register('password')}
          />

          <Input
            label="Подтверждение пароля"
            type="password"
            placeholder="Повторите пароль"
            autoComplete="new-password"
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />

          <AvatarPhotoField name={profileName} disabled={isSubmitting} />

          <Button type="submit" loading={isSubmitting}>
            Зарегистрироваться
          </Button>

          {message && (
            <p className="form-message" role="alert">
              {message}
            </p>
          )}
        </form>

        <p className="auth-footer">
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </p>
      </Card>
    </div>
  );
}

export default RegisterPage;
