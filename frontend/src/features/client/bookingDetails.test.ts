import { describe, expect, it } from 'vitest';

import { ApiError } from '../../api/client';
import { moscowDate, shouldRefreshSlots, slotKey } from './bookingDetails';

describe('booking details', () => {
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
