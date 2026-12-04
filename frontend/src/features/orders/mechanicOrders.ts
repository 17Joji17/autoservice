import type { ApiOrder, ApiOrderWork, OrderStatus, WorkStatusUpdate } from '../../api/orders';

export function nextWorkStatus(
  orderStatus: OrderStatus,
  work: Pick<ApiOrderWork, 'status' | 'mechanicId'>,
  mechanicId: number | undefined,
): WorkStatusUpdate | undefined {
  if (orderStatus !== 'in_progress' || mechanicId === undefined || work.mechanicId !== mechanicId) {
    return undefined;
  }
  if (work.status === 'pending') return 'in_progress';
  if (work.status === 'in_progress') return 'completed';
  return undefined;
}

export function assignedWorkOrders(orders: ApiOrder[], mechanicId: number | undefined) {
  if (mechanicId === undefined) return [];
  return orders.flatMap((order) => {
    const assignedWorks = order.works.filter((work) => work.mechanicId === mechanicId);
    return assignedWorks.length ? [{ order, assignedWorks }] : [];
  });
}
