import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import type { Booking, BookingSlot } from '../../api/booking';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import BookingSlotSelect from './BookingSlotSelect';
import { bookingSlotSchema, type BookingSlotFormData } from './appointmentSchema';
import { moscowDate } from './bookingDetails';
import { useBookingSlots } from './useBookingSlots';

type RescheduleAppointmentFormProps = {
  appointment: Booking;
  pending: boolean;
  onSave: (slot: BookingSlot) => Promise<void>;
  onCancel: () => void;
};

export default function RescheduleAppointmentForm({
  appointment,
  pending,
  onSave,
  onCancel,
}: RescheduleAppointmentFormProps) {
  const {
    register,
    handleSubmit,
    control,
    resetField,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<BookingSlotFormData>({
    resolver: zodResolver(bookingSlotSchema),
    defaultValues: { date: appointment.date, slot: '' },
  });

  const date = useWatch({ control, name: 'date' });
  const availability = useBookingSlots(date, { appointmentId: appointment.id });
  const busy = pending || isSubmitting;
  const clearSlot = () => resetField('slot');
  const changeSlotQuery = () => {
    clearSlot();
    availability.refresh();
  };

  async function onSubmit(data: BookingSlotFormData) {
    const slot = availability.findSlot(data.slot);
    if (!slot) {
      setError('slot', { message: 'Выберите доступное время и пост.' });
      return;
    }
    try {
      await onSave({ date: data.date, ...slot });
    } catch (error) {
      setError('root', { message: availability.submitError(error, clearSlot) });
    }
  }

  return (
    <Card>
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="vehicle-form">
        <h3>Перенос записи</h3>

        <div className="booking-review">
          <p>
            <strong>Услуга:</strong> {appointment.serviceName}
          </p>
          <p>
            <strong>Текущая дата и время:</strong> {appointment.date} в {appointment.time} (Москва),
            пост №{appointment.bayId}
          </p>
        </div>

        <div className="vehicle-form-grid">
          <Input
            label="Новая дата"
            type="date"
            min={moscowDate()}
            disabled={busy}
            error={errors.date?.message}
            {...register('date', { onChange: changeSlotQuery })}
          />
          <BookingSlotSelect
            field={register('slot')}
            availability={availability}
            disabled={busy}
            error={errors.slot?.message}
          />
        </div>

        {errors.root?.message && (
          <p className="form-message" role="alert">
            {errors.root.message}
          </p>
        )}

        <div className="vehicle-form-actions">
          <Button type="submit" loading={busy} disabled={availability.slots.length === 0}>
            Сохранить перенос
          </Button>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Отмена
          </Button>
        </div>
      </form>
    </Card>
  );
}
