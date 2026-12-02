import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import Card from '../../components/ui/Card';

import type { BookingInput, CatalogService } from '../../api/booking';
import type { Vehicle } from './types';
import BookingSlotSelect from './BookingSlotSelect';
import { moscowDate } from './bookingDetails';
import { useBookingSlots } from './useBookingSlots';

import { appointmentSchema, type AppointmentFormData } from './appointmentSchema';

type AppointmentFormProps = {
  vehicles: Vehicle[];
  services: CatalogService[];
  pending: boolean;
  onSave: (appointment: BookingInput) => Promise<void>;
  onCancel: () => void;
};

function AppointmentForm({ vehicles, services, pending, onSave, onCancel }: AppointmentFormProps) {
  const {
    register,
    handleSubmit,
    control,
    resetField,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<AppointmentFormData>({
    resolver: zodResolver(appointmentSchema),
    mode: 'onSubmit',
    defaultValues: {
      vehicleId: vehicles.length > 0 ? String(vehicles[0].id) : '',
      serviceId: '',
      date: '',
      slot: '',
      problemDescription: '',
    },
  });

  const serviceId = useWatch({ control, name: 'serviceId' });
  const date = useWatch({ control, name: 'date' });
  const availability = useBookingSlots(date, Number(serviceId));
  const busy = pending || isSubmitting;
  const clearSlot = () => resetField('slot');
  const changeSlotQuery = () => {
    clearSlot();
    availability.refresh();
  };

  async function onSubmit(data: AppointmentFormData) {
    const slot = availability.findSlot(data.slot);
    if (!slot) {
      setError('slot', { message: 'Выберите доступное время и пост.' });
      return;
    }
    try {
      await onSave({
        date: data.date,
        ...slot,
        vehicleId: Number(data.vehicleId),
        serviceId: Number(data.serviceId),
        problemDescription: data.problemDescription,
      });
    } catch (error) {
      setError('root', { message: availability.submitError(error, clearSlot) });
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="vehicle-form">
        <h3>Новая запись на обслуживание</h3>

        <div className="vehicle-form-grid">
          <div className="appointment-form-field">
            <label htmlFor="appointment-vehicle">Автомобиль</label>

            <select
              id="appointment-vehicle"
              className="appointment-select"
              disabled={busy}
              {...register('vehicleId')}
            >
              <option value="">Выберите автомобиль</option>

              {vehicles.map((vehicle) => (
                <option key={vehicle.id} value={vehicle.id}>
                  {vehicle.brand} {vehicle.model} — {vehicle.licensePlate}
                </option>
              ))}
            </select>

            {errors.vehicleId?.message && (
              <span className="appointment-field-error">{errors.vehicleId.message}</span>
            )}
          </div>

          <div className="appointment-form-field">
            <label htmlFor="appointment-service">Услуга</label>

            <select
              id="appointment-service"
              className="appointment-select"
              disabled={busy}
              {...register('serviceId', { onChange: changeSlotQuery })}
            >
              <option value="">Выберите услугу</option>

              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name} — {service.durationMinutes} мин.
                </option>
              ))}
            </select>

            {errors.serviceId?.message && (
              <span className="appointment-field-error">{errors.serviceId.message}</span>
            )}
          </div>

          <Input
            label="Дата обслуживания"
            type="date"
            error={errors.date?.message}
            min={moscowDate()}
            disabled={busy}
            {...register('date', { onChange: changeSlotQuery })}
          />

          <BookingSlotSelect
            field={register('slot')}
            availability={availability}
            disabled={busy}
            error={errors.slot?.message}
          />

          <div className="appointment-form-field appointment-form-field--full">
            <label htmlFor="appointment-problem">Описание проблемы</label>

            <textarea
              id="appointment-problem"
              rows={4}
              placeholder="Например, появился посторонний шум при движении..."
              disabled={busy}
              {...register('problemDescription')}
            />

            {errors.problemDescription?.message && (
              <span className="appointment-field-error">{errors.problemDescription.message}</span>
            )}
          </div>
        </div>

        {errors.root?.message && (
          <p className="form-message" role="alert">
            {errors.root.message}
          </p>
        )}

        <div className="vehicle-form-actions">
          <Button type="submit" disabled={busy || availability.slots.length === 0}>
            Создать запись
          </Button>

          <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}

export default AppointmentForm;
