import type { OrderStatus } from '../../api/orders';

export const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
  created: ['in_progress', 'cancelled'],
  in_progress: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export function canChangeOrderStatus(current: OrderStatus, next: OrderStatus): boolean {
  return allowedTransitions[current].includes(next);
}
