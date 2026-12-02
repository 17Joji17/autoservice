import { useId } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import Button from '../../components/ui/Button';
import { slotKey } from './bookingDetails';
import type { useBookingSlots } from './useBookingSlots';

type BookingSlotSelectProps = {
  field: UseFormRegisterReturn;
  availability: ReturnType<typeof useBookingSlots>;
  disabled: boolean;
  error?: string;
};

export default function BookingSlotSelect({
  field,
  availability,
  disabled,
  error,
}: BookingSlotSelectProps) {
  const id = useId();
  const { slots, ready, loading, error: loadError, refresh } = availability;

  return (
    <div className="appointment-form-field">
      <label htmlFor={id}>Свободное время (Москва)</label>
      <select
        id={id}
        className="appointment-select"
        disabled={disabled || slots.length === 0}
        {...field}
      >
        <option value="">Выберите время и пост</option>
        {slots.map((slot) => (
          <option key={slotKey(slot)} value={slotKey(slot)}>
            {slot.time} — пост №{slot.bayId}
          </option>
        ))}
      </select>
      {error && (
        <span className="appointment-field-error" role="alert">
          {error}
        </span>
      )}
      {loading && <span role="status">Загружаем свободное время…</span>}
      {ready && slots.length === 0 && (
        <span role="status">На выбранную дату нет свободных интервалов.</span>
      )}
      {loadError && (
        <>
          <span className="appointment-field-error" role="alert">
            {loadError}
          </span>
          <Button variant="secondary" onClick={refresh} disabled={disabled}>
            Повторить загрузку
          </Button>
        </>
      )}
    </div>
  );
}
