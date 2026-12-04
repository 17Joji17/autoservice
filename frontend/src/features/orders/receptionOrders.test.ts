import { describe, expect, it } from 'vitest';
import type { ApiOrder, ApiOrderWork } from '../../api/orders';
import { calculateOrderPricing } from './orderPricing';
import {
  canAssignWork,
  canChangeServerOrderStatus,
  canCreateOrderForAppointment,
} from './receptionOrders';

const baseWork: ApiOrderWork = {
  id: 1,
  name: 'Диагностика',
  quantity: 1,
  unitPrice: 1250,
  mechanicId: null,
  status: 'pending',
  isBaseService: true,
};

describe('reception order rules', () => {
  it('uses the appointment order ID even when its order page has not been loaded', () => {
    expect(canCreateOrderForAppointment({ status: 'created', orderId: null })).toBe(true);
    expect(canCreateOrderForAppointment({ status: 'confirmed', orderId: null })).toBe(true);
    expect(canCreateOrderForAppointment({ status: 'cancelled', orderId: null })).toBe(false);
    expect(canCreateOrderForAppointment({ status: 'confirmed', orderId: 205 })).toBe(false);
  });
  it('only closes an in-progress order with at least one work and all works completed', () => {
    const completed = { ...baseWork, status: 'completed' as const };
    expect(canChangeServerOrderStatus({ status: 'created', works: [completed] }, 'completed')).toBe(
      false,
    );
    expect(canChangeServerOrderStatus({ status: 'in_progress', works: [] }, 'completed')).toBe(
      false,
    );
    expect(
      canChangeServerOrderStatus(
        {
          status: 'in_progress',
          works: [completed, { ...baseWork, id: 2 }],
        },
        'completed',
      ),
    ).toBe(false);
    expect(
      canChangeServerOrderStatus({ status: 'in_progress', works: [completed] }, 'completed'),
    ).toBe(true);
  });

  it('limits starts and cancellations to the server transitions', () => {
    expect(canChangeServerOrderStatus({ status: 'created', works: [] }, 'in_progress')).toBe(true);
    expect(canChangeServerOrderStatus({ status: 'created', works: [] }, 'cancelled')).toBe(true);
    expect(canChangeServerOrderStatus({ status: 'in_progress', works: [] }, 'cancelled')).toBe(
      true,
    );
    expect(canChangeServerOrderStatus({ status: 'completed', works: [] }, 'cancelled')).toBe(false);
    expect(canChangeServerOrderStatus({ status: 'cancelled', works: [] }, 'in_progress')).toBe(
      false,
    );
  });

  it('only allows assignment of pending work in an open order', () => {
    expect(canAssignWork('created', 'pending')).toBe(true);
    expect(canAssignWork('in_progress', 'pending')).toBe(true);
    expect(canAssignWork('in_progress', 'in_progress')).toBe(false);
    expect(canAssignWork('created', 'completed')).toBe(false);
    expect(canAssignWork('completed', 'pending')).toBe(false);
    expect(canAssignWork('cancelled', 'pending')).toBe(false);
  });

  it('uses the exact server totals and shows the base service only as a breakdown', () => {
    const order: ApiOrder = {
      id: 42,
      appointmentId: 7,
      clientId: 12,
      clientName: 'Клиент',
      clientEmail: 'client@example.com',
      clientPhone: '+79991234567',
      vehicleId: 3,
      vehicleName: 'Toyota Camry',
      licensePlate: 'TEST123',
      serviceName: baseWork.name,
      problemDescription: '',
      appointmentAt: '2027-01-15T10:00:00+03:00',
      createdAt: '2027-01-10T12:00:00+03:00',
      status: 'created',
      works: [baseWork],
      parts: [],
      attachments: [],
      worksTotal: 1250,
      partsTotal: 400.25,
      preliminaryTotal: 1250,
      actualTotal: 1650.25,
    };

    expect(calculateOrderPricing(order)).toEqual({
      baseServicePrice: 1250,
      worksTotal: 1250,
      partsTotal: 400.25,
      preliminaryTotal: 1250,
      actualTotal: 1650.25,
    });
  });
});
