import type { ApiOrder } from '../../api/orders';

export function calculateOrderPricing(
  order: Pick<ApiOrder, 'works' | 'worksTotal' | 'partsTotal' | 'preliminaryTotal' | 'actualTotal'>,
) {
  const baseService = order.works.find((work) => work.isBaseService);
  return {
    baseServicePrice: baseService ? baseService.quantity * baseService.unitPrice : 0,
    worksTotal: order.worksTotal,
    partsTotal: order.partsTotal,
    preliminaryTotal: order.preliminaryTotal,
    actualTotal: order.actualTotal,
  };
}
