import { bookingApi } from '../../api/booking';
import type { AppointmentStatus, Booking, BookingSlot, Slot } from '../../api/booking';
import { ApiError, apiErrorMessage } from '../../api/client';
import type { useAuth } from '../../context/AuthContext';

const dateFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Moscow',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function moscowDate(date = new Date()) {
  return dateFormatter.format(date);
}

export const bookingStatusLabels: Record<AppointmentStatus, string> = {
  created: 'Ожидает подтверждения',
  confirmed: 'Готова к приёму',
  cancelled: 'Отменена',
};

export function slotKey({ time, bayId }: Slot) {
  return `${time}/${bayId}`;
}

export function canCancelAppointment(appointment: Pick<Booking, 'status' | 'orderStatus'>) {
  return (
    appointment.status !== 'cancelled' &&
    (appointment.orderStatus === null || appointment.orderStatus === 'created')
  );
}

export function canManageAppointment(
  appointment: Pick<Booking, 'status' | 'startsAt' | 'orderStatus'>,
  now = Date.now(),
) {
  return (
    appointment.status !== 'cancelled' &&
    Date.parse(appointment.startsAt) > now &&
    (appointment.orderStatus === null || appointment.orderStatus === 'created')
  );
}

export function assertAvailableSlot(slot: Slot, slots: Slot[]) {
  const selected = slotKey(slot);
  if (!slots.some((candidate) => slotKey(candidate) === selected)) {
    throw new ApiError(409, 'conflict', 'Selected slot is no longer available');
  }
}

export async function rescheduleWithAvailabilityCheck(
  withAuth: ReturnType<typeof useAuth>['withAuth'],
  appointmentId: number,
  slot: BookingSlot,
) {
  const { slots } = await withAuth((token) =>
    bookingApi.getRescheduleAvailability(token, appointmentId, slot.date),
  );
  assertAvailableSlot(slot, slots);
  return withAuth((token) => bookingApi.rescheduleAppointment(token, appointmentId, slot));
}

export function shouldRefreshSlots(error: unknown) {
  return (
    error instanceof ApiError &&
    ((error.status === 409 && error.code === 'conflict') || error.code === 'invalid_slot')
  );
}

export function bookingErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'conflict':
        return 'Возник конфликт данных. Обновите список и повторите действие.';
      case 'invalid_slot':
        return 'Это время больше недоступно. Выберите другой интервал.';
      case 'not_reschedulable':
        return 'Эту запись уже нельзя перенести.';
      case 'not_cancellable':
        return 'Эту запись уже нельзя отменить.';
      case 'service_unavailable':
        return 'Услуга больше недоступна для записи.';
      case 'invalid_relation':
        return 'Выбранный автомобиль или пост больше недоступен.';
      case 'not_found':
        return 'Данные больше недоступны. Обновите страницу или повторите загрузку.';
      case 'validation_error':
        return 'Проверьте данные формы и попробуйте ещё раз.';
    }
    if (error.status === 409) return 'Возник конфликт данных. Повторите действие.';
  }
  return apiErrorMessage(error);
}
