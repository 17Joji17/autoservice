import type { Service, Vehicle } from '../features/client/types';
import { apiRequest } from './client';

export type VehicleInput = Omit<Vehicle, 'id'>;
export type CatalogService = Service & { isAvailable: boolean };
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
};

type Availability = { date: string; serviceId: number; slots: Slot[] };

export const bookingApi = {
  listVehicles: (token: string, signal: AbortSignal) =>
    apiRequest<Vehicle[]>('/vehicles', { token, signal }),
  createVehicle: (token: string, body: VehicleInput) =>
    apiRequest<Vehicle>('/vehicles', { method: 'POST', token, body }),
  updateVehicle: (token: string, id: number, body: VehicleInput) =>
    apiRequest<Vehicle>(`/vehicles/${id}`, { method: 'PATCH', token, body }),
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
  listAppointments: (token: string, signal: AbortSignal) =>
    apiRequest<Booking[]>('/appointments', { token, signal }),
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
