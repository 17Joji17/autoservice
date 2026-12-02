import { useEffect, useState } from 'react';
import { bookingApi } from '../../api/booking';
import type { Slot } from '../../api/booking';
import { moscowDate, shouldRefreshSlots, slotKey, bookingErrorMessage } from './bookingDetails';

type SlotResult = {
  query: string;
  slots: Slot[];
  error: string;
};

export function useBookingSlots(date: string, serviceId: number) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<SlotResult>();
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= moscowDate();
  const query = serviceId > 0 && validDate ? `${date}/${serviceId}/${attempt}` : '';

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    bookingApi.getAvailability(date, serviceId, controller.signal).then(
      ({ slots }) => {
        if (!controller.signal.aborted) setResult({ query, slots, error: '' });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ query, slots: [], error: bookingErrorMessage(error) });
        }
      },
    );
    return () => controller.abort();
  }, [date, serviceId, query]);

  const current = query && result?.query === query ? result : undefined;
  const slots = current?.slots ?? [];

  function refresh() {
    setAttempt((value) => value + 1);
  }

  return {
    slots,
    ready: Boolean(current && !current.error),
    loading: Boolean(query && !current),
    error: current?.error ?? '',
    refresh,
    findSlot: (key: string) => slots.find((slot) => slotKey(slot) === key),
    submitError(error: unknown, clearSlot: () => void) {
      if (!shouldRefreshSlots(error)) return bookingErrorMessage(error);
      clearSlot();
      refresh();
      return 'Выбранный интервал больше недоступен. Выберите другое время или пост.';
    },
  };
}
