import { describe, expect, it } from 'vitest';

import { ApiError } from '../../api/client';
import {
  canCancelAppointment,
  canManageAppointment,
  moscowDate,
  shouldRefreshSlots,
  slotKey,
} from './bookingDetails';

describe('booking details', () => {
  it('only allows future active appointments without a started or closed order', () => {
    const now = Date.parse('2027-01-15T08:00:00+03:00');
    const appointment = { status: 'confirmed' as const, startsAt: '2027-01-15T09:00:00+03:00' };
    expect(canManageAppointment({ ...appointment, orderStatus: null }, now)).toBe(true);
    expect(canManageAppointment({ ...appointment, orderStatus: 'created' }, now)).toBe(true);
    for (const orderStatus of ['in_progress', 'completed', 'cancelled'] as const) {
      expect(canManageAppointment({ ...appointment, orderStatus }, now)).toBe(false);
    }
    expect(
      canManageAppointment({ ...appointment, status: 'cancelled', orderStatus: null }, now),
    ).toBe(false);
    expect(
      canManageAppointment(
        { ...appointment, startsAt: '2027-01-15T07:00:00+03:00', orderStatus: null },
        now,
      ),
    ).toBe(false);
  });
  it('uses the Moscow date across midnight', () => {
    expect(moscowDate(new Date('2027-01-10T20:59:59Z'))).toBe('2027-01-10');
    expect(moscowDate(new Date('2027-01-10T21:00:00Z'))).toBe('2027-01-11');
  });

  it('distinguishes bays that are available at the same time', () => {
    expect(slotKey({ time: '09:30', bayId: 1 })).not.toBe(slotKey({ time: '09:30', bayId: 2 }));
  });

  it('refreshes slots when a chosen interval is unavailable', () => {
    expect(shouldRefreshSlots(new ApiError(409, 'conflict', 'Conflict'))).toBe(true);
    expect(shouldRefreshSlots(new ApiError(422, 'invalid_slot', 'Invalid slot'))).toBe(true);
    expect(shouldRefreshSlots(new ApiError(409, 'not_reschedulable', 'Forbidden move'))).toBe(
      false,
    );
  });
});

it('cancellation depends on actual order state while rescheduling also needs a future time', () => {
  const past = {
    status: 'confirmed' as const,
    startsAt: '2020-01-01T09:00:00+03:00',
    orderStatus: 'created' as const,
  };
  expect(canCancelAppointment(past)).toBe(true);
  expect(canManageAppointment(past, Date.parse('2027-01-01'))).toBe(false);
  expect(canCancelAppointment({ ...past, orderStatus: 'in_progress' })).toBe(false);
  expect(canCancelAppointment({ ...past, status: 'cancelled' })).toBe(false);
});
