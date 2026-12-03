import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';

import { apiErrorMessage } from '../../api/client';
import type { ProfileInput } from '../../api/auth';

import AvatarPhotoField from '../auth/AvatarPhotoField';
import { clientSchema, type ClientFormData } from './clientSchema';

type EditClientFormProps = {
  client: ProfileInput;
  onSave: (data: ClientFormData) => Promise<void>;
  onCancel: () => void;
};

function EditClientForm({ client, onSave, onCancel }: EditClientFormProps) {
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ClientFormData>({
    resolver: zodResolver(clientSchema),
    mode: 'onSubmit',
    defaultValues: {
      name: client.name,
      email: client.email,
      phone: client.phone,
    },
  });

  const profileName = useWatch({ control, name: 'name' });

  return (
    <Card>
      <form
        className="vehicle-form"
        noValidate
        onSubmit={handleSubmit(async (data) => {
          try {
            await onSave(data);
          } catch (error) {
            setError('root', { message: apiErrorMessage(error) });
          }
        })}
      >
        <h3>Редактирование личных данных</h3>

        <div className="vehicle-form-grid">
          <Input
            label="Имя"
            placeholder="Иван Иванов"
            error={errors.name?.message}
            {...register('name')}
          />

          <Input
            label="Электронная почта"
            type="email"
            placeholder="ivan@example.com"
            error={errors.email?.message}
            {...register('email')}
          />

          <Input
            label="Телефон"
            type="tel"
            placeholder="+7 999 123-45-67"
            error={errors.phone?.message}
            {...register('phone')}
          />
        </div>

        <AvatarPhotoField name={profileName} disabled={isSubmitting} />

        {errors.root?.message && (
          <p className="form-message" role="alert">
            {errors.root.message}
          </p>
        )}

        <div className="vehicle-form-actions">
          <Button type="submit" disabled={isSubmitting}>
            Сохранить изменения
          </Button>

          <Button type="button" variant="secondary" onClick={onCancel} disabled={isSubmitting}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default EditClientForm;
