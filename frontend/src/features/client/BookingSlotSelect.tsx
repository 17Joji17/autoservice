import { useId } from 'react';
import type { UseFormRegisterReturn } from 'react-hook-form';

import type { Slot } from '../../api/booking';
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
  const slotsByBay = new Map<number, Slot[]>();
  for (const slot of slots) {
    const baySlots = slotsByBay.get(slot.bayId) ?? [];
    baySlots.push(slot);
    slotsByBay.set(slot.bayId, baySlots);
  }
  const bays = [...slotsByBay.entries()].sort(([a], [b]) => a - b);

  return (
    <fieldset
      className="booking-choice booking-choice--slots"
      disabled={disabled}
      aria-describedby={error ? id : undefined}
    >
      <legend>
        Свободное время (Москва) <span aria-hidden="true">*</span>
      </legend>
      {bays.length > 0 && (
        <div className="booking-bays">
          {bays.map(([bayId, baySlots]) => {
            const bayHeading = `${id}-bay-${bayId}`;
            return (
              <section key={bayId} className="booking-bay" aria-labelledby={bayHeading}>
                <h4 id={bayHeading}>Пост №{bayId}</h4>
                <div className="booking-choice-grid">
                  {baySlots
                    .sort((a, b) => a.time.localeCompare(b.time))
                    .map((slot) => (
                      <label key={slotKey(slot)} className="booking-option booking-slot-option">
                        <input
                          type="radio"
                          required
                          aria-required="true"
                          value={slotKey(slot)}
                          {...field}
                          aria-invalid={Boolean(error)}
                          aria-describedby={bayHeading}
                        />
                        <strong>{slot.time}</strong>
                      </label>
                    ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {!loading && !ready && !loadError && <p>Выберите дату, чтобы увидеть свободное время.</p>}
      {error && (
        <span className="appointment-field-error" id={id} role="alert">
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
    </fieldset>
  );
}
