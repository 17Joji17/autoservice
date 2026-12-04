import axios from 'axios';
import { ApiError, baseUrl } from './client';

export type StockPart = {
  id: number;
  name: string;
  sku: string;
  quantity: number;
  unitPrice: number;
};
export type Movement = {
  id: number;
  quantity: number;
  note: string;
  orderId: number | null;
  createdAt: string;
};
export type Notification = {
  id: number;
  appointmentId: number;
  orderId: number | null;
  message: string;
  createdAt: string;
  readAt: string | null;
};
export type Report = {
  appointments: number;
  orders: number;
  completedOrders: number;
  revenue: number;
  popularServices: { serviceId: number; name: string; orders: number }[];
  employees: { id: number; name: string; pending: number; inProgress: number; completed: number }[];
};

async function request<T>(
  token: string,
  path: string,
  method = 'GET',
  data?: unknown,
  signal?: AbortSignal,
) {
  try {
    return await axios.request<T>({
      baseURL: baseUrl,
      url: path,
      method,
      data,
      signal,
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    if (axios.isCancel(error)) throw error;
    if (axios.isAxiosError(error)) {
      const body = error.response?.data;
      throw new ApiError(
        error.response?.status ?? 0,
        body?.error?.code ?? 'network_error',
        body?.error?.message ?? 'Не удалось выполнить запрос. Повторите попытку.',
      );
    }
    throw error;
  }
}
export const operationsApi = {
  inventory: async (token: string, signal?: AbortSignal) =>
    (await request<StockPart[]>(token, '/inventory', 'GET', undefined, signal)).data,
  createPart: async (token: string, part: Omit<StockPart, 'id'>) =>
    (await request<StockPart>(token, '/inventory', 'POST', part)).data,
  adjustPart: async (token: string, id: number, quantity: number, note: string) =>
    (await request<StockPart>(token, `/inventory/${id}/movements`, 'POST', { quantity, note }))
      .data,
  movements: async (token: string, id: number, offset = 0, signal?: AbortSignal) => {
    const r = await request<Movement[]>(
      token,
      `/inventory/${id}/movements?limit=50&offset=${offset}`,
      'GET',
      undefined,
      signal,
    );
    return { items: r.data, hasMore: r.headers['x-has-more'] === 'true' };
  },
  report: async (token: string, from: string, to: string, signal?: AbortSignal) =>
    (
      await request<Report>(
        token,
        `/reports?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        'GET',
        undefined,
        signal,
      )
    ).data,
  notifications: async (token: string, offset: number, signal?: AbortSignal) => {
    const r = await request<Notification[]>(
      token,
      `/notifications?limit=50&offset=${offset}`,
      'GET',
      undefined,
      signal,
    );
    return { items: r.data, hasMore: r.headers['x-has-more'] === 'true' };
  },
  readNotification: async (token: string, id: number) => {
    await request(token, `/notifications/${id}/read`, 'PATCH');
  },
};
