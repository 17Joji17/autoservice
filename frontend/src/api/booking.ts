import { fetchPage } from './pagination';
import type { Service, Vehicle } from '../features/client/types';
import { apiRequest } from './client';
import type { OrderStatus } from './orders';

export type VehicleInput = Omit<Vehicle, 'id' | 'photoVersion'>;
export type CatalogService = Service & {
  isAvailable: boolean;
  categoryId: number | null;
  categoryName: string | null;
};
export type AppointmentStatus = 'created' | 'confirmed' | 'cancelled';
export type Slot = { time: string; bayId: number };
export type BookingSlot = Slot & { date: string };
export type BookingInput = BookingSlot & {
  serviceId: number;
  vehicleId: number;
  problemDescription: string;
};

export type Booking = BookingInput & {
  id: number;
  clientId: number;
  clientName: string;
  clientEmail: string;
  clientPhone: string;
  vehicleName: string;
  licensePlate: string;
  serviceName: string;
  status: AppointmentStatus;
  startsAt: string;
  endsAt: string;
  orderId: number | null;
  orderStatus: OrderStatus | null;
};

type Availability = { date: string; serviceId: number; slots: Slot[] };

export const bookingApi = {
  listVehicles: (token: string, signal: AbortSignal) =>
    apiRequest<Vehicle[]>('/vehicles', { token, signal }),
  createVehicle: (token: string, body: VehicleInput) =>
    apiRequest<Vehicle>('/vehicles', { method: 'POST', token, body }),
  updateVehicle: (token: string, id: number, body: VehicleInput) =>
    apiRequest<Vehicle>(`/vehicles/${id}`, { method: 'PATCH', token, body }),
  getVehiclePhoto: (token: string, id: number) =>
    apiRequest(`/vehicles/${id}/photo`, { token, responseType: 'blob' }),
  uploadVehiclePhoto: (token: string, id: number, file: File) => {
    const body = new FormData();
    body.append('file', file);
    return apiRequest<Vehicle>(`/vehicles/${id}/photo`, { method: 'POST', token, body });
  },
  deleteVehiclePhoto: (token: string, id: number) =>
    apiRequest<Vehicle>(`/vehicles/${id}/photo`, { method: 'DELETE', token }),
  listServices: (signal: AbortSignal) => apiRequest<CatalogService[]>('/services', { signal }),
  getAvailability: (date: string, serviceId: number, signal?: AbortSignal) => {
    const query = new URLSearchParams({ date, serviceId: String(serviceId) });
    return apiRequest<Availability>(`/availability?${query}`, { signal });
  },
  getRescheduleAvailability: (
    token: string,
    appointmentId: number,
    date: string,
    signal?: AbortSignal,
  ) =>
    apiRequest<Availability>(
      `/appointments/${appointmentId}/availability?${new URLSearchParams({ date })}`,
      {
        token,
        signal,
      },
    ),
  listAppointments: (
    token: string,
    signal: AbortSignal,
    offset: number,
    filters: { status?: AppointmentStatus; date?: string; q?: string; mechanicId?: string } = {},
  ) => fetchPage<Booking>('/appointments', token, signal, offset, filters),
  confirmAppointment: (token: string, id: number) =>
    apiRequest<Booking>(`/appointments/${id}/status`, {
      method: 'PATCH',
      token,
      body: { status: 'confirmed' },
    }),
  createAppointment: (token: string, body: BookingInput) =>
    apiRequest<Booking>('/appointments', { method: 'POST', token, body }),
  rescheduleAppointment: (token: string, id: number, body: BookingSlot) =>
    apiRequest<Booking>(`/appointments/${id}/reschedule`, { method: 'POST', token, body }),
  cancelAppointment: (token: string, id: number) =>
    apiRequest<Booking>(`/appointments/${id}/cancel`, { method: 'POST', token }),
};
