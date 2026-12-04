import type { CatalogService } from './booking';
import { apiRequest } from './client';

export type ServiceInput = Omit<CatalogService, 'id' | 'categoryName' | 'categoryId'> & {
  categoryId?: number | null;
};

export const adminCatalogApi = {
  list: (token: string, signal: AbortSignal) =>
    apiRequest<CatalogService[]>('/admin/services', { token, signal }),
  create: (token: string, body: ServiceInput) =>
    apiRequest<CatalogService>('/services', { method: 'POST', token, body }),
  update: (token: string, id: number, body: ServiceInput) =>
    apiRequest<CatalogService>(`/services/${id}`, { method: 'PATCH', token, body }),
};

export type ServiceCategory = { id: number; name: string; description: string };
type CategoryInput = Omit<ServiceCategory, 'id'>;

export const serviceCategoriesApi = {
  list: (signal: AbortSignal) => apiRequest<ServiceCategory[]>('/service-categories', { signal }),
  create: (token: string, body: CategoryInput) =>
    apiRequest<ServiceCategory>('/service-categories', { method: 'POST', token, body }),
  update: (token: string, id: number, body: CategoryInput) =>
    apiRequest<ServiceCategory>(`/service-categories/${id}`, { method: 'PATCH', token, body }),
};
