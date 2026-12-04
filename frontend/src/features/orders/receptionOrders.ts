import type { ApiOrder, OrderStatus, OrderStatusUpdate, WorkStatus } from '../../api/orders';
import { ApiError, apiErrorMessage } from '../../api/client';
import { canChangeOrderStatus } from './orderTransitions';
import type { Booking } from '../../api/booking';

export function canCreateOrderForAppointment(appointment: Pick<Booking, 'status' | 'orderId'>) {
  return appointment.status !== 'cancelled' && appointment.orderId === null;
}

export const orderStatusLabels: Record<OrderStatus, string> = {
  created: 'Создан',
  in_progress: 'В работе',
  completed: 'Завершён',
  cancelled: 'Отменён',
};

export const workStatusLabels: Record<WorkStatus, string> = {
  pending: 'Ожидает',
  in_progress: 'В работе',
  completed: 'Завершена',
};

export function canAssignWork(orderStatus: OrderStatus, workStatus: WorkStatus) {
  return (orderStatus === 'created' || orderStatus === 'in_progress') && workStatus === 'pending';
}

export function canChangeServerOrderStatus(
  order: Pick<ApiOrder, 'status' | 'works'>,
  next: OrderStatusUpdate,
) {
  if (!canChangeOrderStatus(order.status, next)) return false;
  return (
    next !== 'completed' ||
    (order.works.length > 0 && order.works.every((work) => work.status === 'completed'))
  );
}

export function matchesMechanic(order: ApiOrder | undefined, filter: string) {
  if (filter === 'all') return true;
  if (filter === 'unassigned')
    return !order || order.works.every((work) => work.mechanicId === null);
  return order?.works.some((work) => String(work.mechanicId) === filter) ?? false;
}

export function receptionErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    switch (error.code) {
      case 'not_found':
        return 'Запись или заказ больше недоступны.';
      case 'invalid_appointment':
        return 'Запись отменена. Создать заказ для неё нельзя.';
      case 'order_locked':
        return 'Добавлять позиции можно только в заказ со статусом «Создан».';
      case 'work_locked':
        return 'Назначение можно изменить только для работы со статусом «Ожидает» в открытом заказе.';
      case 'invalid_mechanic':
        return 'Механик больше недоступен. Обновите список исполнителей.';
      case 'works_incomplete':
        return 'Для завершения заказа механики должны выполнить все работы.';
      case 'invalid_transition':
        return 'Текущий статус изменился. Проверьте обновлённые данные.';
    }
    if (error.status === 404) return 'Данные больше недоступны.';
    if (error.status === 409)
      return 'Данные изменились. Проверьте текущее состояние и повторите действие.';
    if (error.status === 422)
      return 'Сервер отклонил введённые данные. Проверьте поля и повторите попытку.';
  }
  return apiErrorMessage(error);
}
