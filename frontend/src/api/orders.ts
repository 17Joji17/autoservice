import { fetchPage } from './pagination';
import type { OrderAttachment } from './attachments';
import { apiRequest } from './client';

export type OrderStatus = 'created' | 'in_progress' | 'completed' | 'cancelled';
export type OrderStatusUpdate = Exclude<OrderStatus, 'created'>;
export type WorkStatus = 'pending' | 'in_progress' | 'completed';
export type WorkStatusUpdate = Exclude<WorkStatus, 'pending'>;

export type OrderLineInput = {
  inventoryPartId?: number;
  name: string;
  quantity: number;
  unitPrice: number;
};
type OrderLine = OrderLineInput & { id: number };
export type ApiOrderWork = OrderLine & {
  mechanicId: number | null;
  status: WorkStatus;
  isBaseService: boolean;
};

export type OrderTotals = {
  worksTotal: number;
  partsTotal: number;
  preliminaryTotal: number;
  actualTotal: number;
};

export type ApiOrder = OrderTotals & {
  id: number;
  appointmentId: number;
  clientId: number;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  vehicleId: number;
  vehicleName: string;
  licensePlate: string;
  serviceName: string;
  problemDescription: string;
  appointmentAt: string;
  status: OrderStatus;
  createdAt: string;
  works: ApiOrderWork[];
  parts: OrderLine[];
  attachments: OrderAttachment[];
};

export const ordersApi = {
  list: (
    token: string,
    signal: AbortSignal,
    offset: number,
    filters: { status?: OrderStatus; date?: string; q?: string; mechanicId?: string } = {},
  ) => fetchPage<ApiOrder>('/orders', token, signal, offset, filters),
  get: (token: string, id: number) => apiRequest<ApiOrder>(`/orders/${id}`, { token }),
  create: (token: string, appointmentId: number) =>
    apiRequest<ApiOrder>('/orders', { method: 'POST', token, body: { appointmentId } }),
  addWork: (token: string, id: number, body: OrderLineInput) =>
    apiRequest<ApiOrder>(`/orders/${id}/works`, { method: 'POST', token, body }),
  addPart: (token: string, id: number, body: OrderLineInput) =>
    apiRequest<ApiOrder>(`/orders/${id}/parts`, { method: 'POST', token, body }),
  assignWork: (token: string, id: number, workId: number, mechanicId: number | null) =>
    apiRequest<ApiOrder>(`/orders/${id}/works/${workId}/assignee`, {
      method: 'PATCH',
      token,
      body: { mechanicId },
    }),
  updateWorkStatus: (token: string, id: number, workId: number, status: WorkStatusUpdate) =>
    apiRequest<ApiOrder>(`/orders/${id}/works/${workId}/status`, {
      method: 'PATCH',
      token,
      body: { status },
    }),
  updateStatus: (token: string, id: number, status: OrderStatusUpdate) =>
    apiRequest<ApiOrder>(`/orders/${id}/status`, { method: 'PATCH', token, body: { status } }),
};
