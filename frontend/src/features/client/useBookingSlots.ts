import { useEffect, useState } from 'react';
import { bookingApi } from '../../api/booking';
import type { Slot } from '../../api/booking';
import { useAuth } from '../../context/AuthContext';
import { moscowDate, shouldRefreshSlots, slotKey, bookingErrorMessage } from './bookingDetails';

type SlotSource = { serviceId: number } | { appointmentId: number };
type SlotSession = ReturnType<typeof useAuth>['withAuth'] | undefined;

type SlotResult = {
  session: SlotSession;
  query: string;
  slots: Slot[];
  error: string;
};

export function useBookingSlots(date: string, source: SlotSource) {
  const { withAuth } = useAuth();
  const isReschedule = 'appointmentId' in source;
  const id = isReschedule ? source.appointmentId : source.serviceId;
  const session = isReschedule ? withAuth : undefined;
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<SlotResult>();
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && date >= moscowDate();
  const query =
    id > 0 && validDate
      ? `${isReschedule ? 'appointment' : 'service'}/${id}/${date}/${attempt}`
      : '';

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const request = session
      ? session((token) => bookingApi.getRescheduleAvailability(token, id, date, controller.signal))
      : bookingApi.getAvailability(date, id, controller.signal);
    request.then(
      ({ slots }) => {
        if (!controller.signal.aborted) setResult({ query, session, slots, error: '' });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({ query, session, slots: [], error: bookingErrorMessage(error) });
        }
      },
    );
    return () => controller.abort();
  }, [date, id, query, session]);

  const current =
    query && result?.query === query && result.session === session ? result : undefined;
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
