import { afterEach, describe, expect, it, vi } from 'vitest';

import { rescheduleWithAvailabilityCheck } from '../features/client/bookingDetails';
import { bookingApi } from './booking';

const date = '2027-01-15';
const appointmentId = 42;
const serviceId = 3;
const slot = { date, time: '10:30', bayId: 2 };
const availability = { date, serviceId, slots: [{ time: slot.time, bayId: slot.bayId }] };
const rescheduleAvailabilityPath = `/appointments/${appointmentId}/availability?date=${date}`;
const authorize = <T>(request: (token: string) => Promise<T>) => request('test-jwt');

afterEach(() => vi.unstubAllGlobals());

describe('booking availability', () => {
  it('keeps availability for new appointments public and keyed by service', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json(availability));
    vi.stubGlobal('fetch', fetchMock);

    await expect(bookingApi.getAvailability(date, serviceId)).resolves.toEqual(availability);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url).endsWith(`/availability?date=${date}&serviceId=${serviceId}`)).toBe(true);
    expect(options?.method).toBe('GET');
    expect(new Headers(options?.headers).get('Authorization')).toBeNull();
  });

  it('requests reschedule slots by appointment ID with JWT, date and abort signal', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(Response.json(availability));
    vi.stubGlobal('fetch', fetchMock);
    const signal = new AbortController().signal;

    await expect(
      bookingApi.getRescheduleAvailability('test-jwt', appointmentId, date, signal),
    ).resolves.toEqual(availability);
    const [url, options] = fetchMock.mock.calls[0];
    expect(String(url).endsWith(rescheduleAvailabilityPath)).toBe(true);
    expect(options).toMatchObject({ method: 'GET', signal });
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer test-jwt');
  });

  it('rechecks the protected availability before posting the selected slot', async () => {
    const saved = { id: appointmentId, ...slot };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(availability))
      .mockResolvedValueOnce(Response.json(saved));
    vi.stubGlobal('fetch', fetchMock);

    await expect(rescheduleWithAvailabilityCheck(authorize, appointmentId, slot)).resolves.toEqual(
      saved,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [[getUrl, getOptions], [postUrl, postOptions]] = fetchMock.mock.calls;
    expect(String(getUrl).endsWith(rescheduleAvailabilityPath)).toBe(true);
    expect(String(postUrl).endsWith(`/appointments/${appointmentId}/reschedule`)).toBe(true);
    expect(getOptions?.method).toBe('GET');
    expect(postOptions).toMatchObject({ method: 'POST', body: JSON.stringify(slot) });
    expect(new Headers(getOptions?.headers).get('Authorization')).toBe('Bearer test-jwt');
    expect(new Headers(postOptions?.headers).get('Authorization')).toBe('Bearer test-jwt');
  });

  it('does not post the reschedule when the same time is available only at another bay', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ ...availability, slots: [{ time: slot.time, bayId: 1 }] }),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      rescheduleWithAvailabilityCheck(authorize, appointmentId, slot),
    ).rejects.toMatchObject({
      status: 409,
      code: 'conflict',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves backend errors and does not submit after failed availability checks', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json(
          { error: { code: 'not_reschedulable', message: 'Cannot reschedule' } },
          { status: 409 },
        ),
      );
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      rescheduleWithAvailabilityCheck(authorize, appointmentId, slot),
    ).rejects.toMatchObject({
      status: 409,
      code: 'not_reschedulable',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
