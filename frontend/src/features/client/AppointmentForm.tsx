import Select from '../../components/ui/Select';
import Textarea from '../../components/ui/Textarea';
import { useState } from 'react';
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
    trigger,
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

  const [step, setStep] = useState(0);
  const steps = ['Автомобиль', 'Услуга', 'Дата и время', 'Подтверждение'];
  const vehicleId = useWatch({ control, name: 'vehicleId' });
  const selectedSlot = useWatch({ control, name: 'slot' });
  const serviceId = useWatch({ control, name: 'serviceId' });
  const date = useWatch({ control, name: 'date' });
  const availability = useBookingSlots(date, { serviceId: Number(serviceId) });
  const busy = pending || isSubmitting;
  const clearSlot = () => resetField('slot');
  const changeSlotQuery = () => {
    clearSlot();
    availability.refresh();
  };

  async function nextStep() {
    if (busy) return;
    const fields =
      step === 0
        ? (['vehicleId'] as const)
        : step === 1
          ? (['serviceId'] as const)
          : (['date', 'slot'] as const);
    if (await trigger([...fields], { shouldFocus: true })) setStep(Math.min(step + 1, 3));
  }

  async function onSubmit(data: AppointmentFormData) {
    const slot = availability.findSlot(data.slot);
    if (!slot) {
      setStep(2);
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
      setError('root', {
        message: availability.submitError(error, () => {
          clearSlot();
          setStep(2);
        }),
      });
    }
  }

  return (
    <Card>
      <form
        onSubmit={
          step === 3
            ? handleSubmit(onSubmit)
            : (event) => {
                event.preventDefault();
                void nextStep();
              }
        }
        noValidate
        className="vehicle-form"
      >
        <h3>Новая запись на обслуживание</h3>

        <ol className="wizard-steps" aria-label="Шаги записи">
          {steps.map((label, index) => (
            <li key={label} aria-current={index === step ? 'step' : undefined}>
              {index + 1}. <span>{label}</span>
            </li>
          ))}
        </ol>
        <p className="wizard-title" role="status">
          Шаг {step + 1} из 4 · {steps[step]}
        </p>
        <div className="vehicle-form-grid wizard-fields">
          <div className="appointment-form-field" hidden={step !== 0}>
            <Select
              label="Автомобиль"
              error={errors.vehicleId?.message}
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
            </Select>
          </div>

          <div className="appointment-form-field" hidden={step !== 1}>
            <Select
              label="Услуга"
              error={errors.serviceId?.message}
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
            </Select>
          </div>

          <div className="wizard-slot" hidden={step !== 2}>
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
          </div>
          <div className="booking-review" hidden={step !== 3}>
            <strong>
              {vehicles.find((vehicle) => vehicle.id === Number(vehicleId))?.licensePlate}
            </strong>
            <span>{services.find((service) => service.id === Number(serviceId))?.name}</span>
            <span>
              {date} · {availability.findSlot(selectedSlot)?.time} (Москва) · пост №
              {availability.findSlot(selectedSlot)?.bayId}
            </span>
          </div>
          <div className="appointment-form-field appointment-form-field--full" hidden={step !== 3}>
            <Textarea
              label="Описание проблемы"
              error={errors.problemDescription?.message}
              rows={4}
              placeholder="Например, появился посторонний шум при движении..."
              disabled={busy}
              {...register('problemDescription')}
            />
          </div>
        </div>

        {errors.root?.message && (
          <p className="form-message" role="alert">
            {errors.root.message}
          </p>
        )}

        <div className="vehicle-form-actions">
          {step > 0 && (
            <Button variant="outline" disabled={busy} onClick={() => setStep(step - 1)}>
              Назад
            </Button>
          )}
          <Button
            type="submit"
            loading={busy}
            disabled={step === 3 && availability.slots.length === 0}
          >
            {step === 3 ? 'Подтвердить запись' : 'Продолжить'}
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
