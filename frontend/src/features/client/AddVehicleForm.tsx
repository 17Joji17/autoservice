import type { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Card from '../../components/ui/Card';

import type { VehicleInput } from '../../api/booking';
import { bookingErrorMessage } from './bookingDetails';

import { vehicleSchema, type VehicleFormData } from './vehicleSchema';

type AddVehicleFormProps = {
  onSave: (vehicle: VehicleInput) => Promise<void>;
  onCancel: () => void;
  pending: boolean;
  initialData?: VehicleInput;
  photoEditor?: ReactNode;
};

function AddVehicleForm({
  onSave,
  onCancel,
  initialData,
  pending,
  photoEditor,
}: AddVehicleFormProps) {
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<VehicleFormData>({
    resolver: zodResolver(vehicleSchema),
    mode: 'onSubmit',
    defaultValues: initialData
      ? {
          brand: initialData.brand,
          model: initialData.model,
          year: String(initialData.year),
          licensePlate: initialData.licensePlate,
        }
      : undefined,
  });

  const busy = pending || isSubmitting;

  async function onSubmit(data: VehicleFormData) {
    try {
      await onSave({ ...data, year: Number(data.year) });
    } catch (error) {
      setError('root', { message: bookingErrorMessage(error) });
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="vehicle-form">
        <h3>{initialData ? 'Редактирование автомобиля' : 'Добавление автомобиля'}</h3>

        <div className="vehicle-form-grid">
          <Input
            label="Марка"
            placeholder="Toyota"
            error={errors.brand?.message}
            disabled={busy}
            {...register('brand')}
          />

          <Input
            label="Модель"
            placeholder="Camry"
            error={errors.model?.message}
            disabled={busy}
            {...register('model')}
          />

          <Input
            label="Год выпуска"
            type="number"
            placeholder="2020"
            error={errors.year?.message}
            disabled={busy}
            {...register('year')}
          />

          <Input
            label="Государственный номер"
            placeholder="А123ВС 78"
            error={errors.licensePlate?.message}
            disabled={busy}
            {...register('licensePlate')}
          />
        </div>

        {photoEditor && (
          <fieldset className="vehicle-form-photo" disabled={busy}>
            <legend>Фото автомобиля</legend>
            {photoEditor}
          </fieldset>
        )}

        {errors.root?.message && (
          <p className="form-message" role="alert">
            {errors.root.message}
          </p>
        )}

        <div className="vehicle-form-actions">
          <Button type="submit" disabled={busy}>
            {initialData ? 'Сохранить изменения' : 'Сохранить автомобиль'}
          </Button>

          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default AddVehicleForm;
