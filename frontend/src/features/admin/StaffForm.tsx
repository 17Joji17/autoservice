import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';

import type { StaffInput } from '../../api/staff';
import Button from '../../components/ui/Button';
import Card from '../../components/ui/Card';
import Input from '../../components/ui/Input';
import { roleInfo } from '../../context/AuthContext';
import AvatarPhotoField from '../auth/AvatarPhotoField';
import { staffRoles, staffSchema, type StaffFormValues } from './adminSchemas';

type StaffFormProps = {
  disabled: boolean;
  onSave: (staff: StaffInput) => Promise<void>;
  onCancel: () => void;
};

export default function StaffForm({ disabled, onSave, onCancel }: StaffFormProps) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StaffFormValues>({
    resolver: zodResolver(staffSchema),
    mode: 'onTouched',
    defaultValues: { role: 'mechanic' },
  });
  const profileName = useWatch({ control, name: 'name', defaultValue: '' });
  const busy = disabled || isSubmitting;

  return (
    <Card>
      <form
        className="admin-service-form"
        autoComplete="off"
        noValidate
        onSubmit={handleSubmit(({ name, phone, email, password, role }) =>
          onSave({ name, phone, email, password, role }),
        )}
      >
        <h3>Добавление сотрудника</h3>

        <div className="admin-form-grid">
          <Input label="Имя" disabled={busy} error={errors.name?.message} {...register('name')} />
          <Input
            label="Электронная почта"
            type="email"
            disabled={busy}
            error={errors.email?.message}
            {...register('email')}
          />
          <Input
            label="Телефон"
            type="tel"
            disabled={busy}
            error={errors.phone?.message}
            {...register('phone')}
          />

          <div className="admin-form-field">
            <label htmlFor="staff-role">Роль</label>
            <select
              id="staff-role"
              className="appointment-select"
              disabled={busy}
              {...register('role')}
            >
              {staffRoles.map((role) => (
                <option key={role} value={role}>
                  {roleInfo[role].label}
                </option>
              ))}
            </select>
            {errors.role?.message && (
              <p className="admin-field-error" role="alert">
                {errors.role.message}
              </p>
            )}
          </div>

          <Input
            label="Пароль"
            hint="Не менее 8 символов (кодовых точек Unicode) и не более 72 байт UTF-8. Например, A занимает 1 байт, а Я — 2."
            type="password"
            autoComplete="new-password"
            disabled={busy}
            error={errors.password?.message}
            {...register('password')}
          />
          <Input
            label="Подтверждение пароля"
            type="password"
            autoComplete="new-password"
            disabled={busy}
            error={errors.confirmPassword?.message}
            {...register('confirmPassword')}
          />
        </div>

        <AvatarPhotoField name={profileName} disabled={busy} />

        <div className="admin-form-actions">
          <Button type="submit" disabled={busy}>
            Создать сотрудника
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}
