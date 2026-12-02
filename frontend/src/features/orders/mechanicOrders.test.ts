import { describe, expect, it } from 'vitest';
import type { ApiOrder, ApiOrderWork } from '../../api/orders';
import { assignedWorkOrders, nextWorkStatus } from './mechanicOrders';

const work: ApiOrderWork = {
  id: 10,
  name: 'Диагностика',
  quantity: 1,
  unitPrice: 1250,
  mechanicId: 7,
  status: 'pending',
  isBaseService: true,
};

const order: ApiOrder = {
  id: 1,
  appointmentId: 1,
  clientId: 11,
  clientName: 'Клиент',
  clientEmail: 'client@example.com',
  clientPhone: '+79991234567',
  vehicleId: 2,
  vehicleName: 'Toyota Camry',
  licensePlate: 'TEST123',
  serviceName: work.name,
  problemDescription: '',
  appointmentAt: '2027-01-15T10:00:00+03:00',
  createdAt: '2027-01-10T12:00:00+03:00',
  status: 'in_progress',
  works: [work, { ...work, id: 11, mechanicId: 8 }],
  parts: [],
  attachments: [],
  worksTotal: 2500,
  partsTotal: 0,
  preliminaryTotal: 2500,
  actualTotal: 2500,
};

describe('mechanic orders', () => {
  it('only exposes orders and work assigned to the signed-in mechanic', () => {
    const unrelated = { ...order, id: 2, works: [order.works[1]] };
    expect(assignedWorkOrders([order, unrelated], 7)).toEqual([{ order, assignedWorks: [work] }]);
    expect(assignedWorkOrders([order], undefined)).toEqual([]);
  });

  it('offers the next legal work status for the assignee in an active order', () => {
    expect(nextWorkStatus('in_progress', work, 7)).toBe('in_progress');
    expect(nextWorkStatus('in_progress', { ...work, status: 'in_progress' }, 7)).toBe('completed');
    expect(nextWorkStatus('in_progress', { ...work, status: 'completed' }, 7)).toBeUndefined();
    expect(nextWorkStatus('in_progress', work, 8)).toBeUndefined();
    expect(nextWorkStatus('in_progress', { ...work, mechanicId: null }, 7)).toBeUndefined();
    for (const status of ['created', 'cancelled', 'completed'] as const) {
      expect(nextWorkStatus(status, work, 7)).toBeUndefined();
    }
  });
});
