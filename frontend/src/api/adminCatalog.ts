import type { CatalogService } from './booking';
import { apiRequest } from './client';

export type ServiceInput = Omit<CatalogService, 'id'>;

export const adminCatalogApi = {
  list: (token: string, signal: AbortSignal) =>
    apiRequest<CatalogService[]>('/admin/services', { token, signal }),
  create: (token: string, body: ServiceInput) =>
    apiRequest<CatalogService>('/services', { method: 'POST', token, body }),
  update: (token: string, id: number, body: ServiceInput) =>
    apiRequest<CatalogService>(`/services/${id}`, { method: 'PATCH', token, body }),
};
