import { afterEach, expect, it, vi } from 'vitest';
import { bookingApi } from './booking';

afterEach(() => vi.unstubAllGlobals());

it('gets a protected blob, sends replacement as multipart and returns the version after deletion', async () => {
  const vehicle = { id: 9, brand: 'Toyota', model: 'Camry', year: 2020, licensePlate: 'А123ВС77' };
  const file = new File(['image'], 'photo.png', { type: 'image/png' });
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(new Response(file, { headers: { 'Content-Type': file.type } }))
    .mockResolvedValueOnce(Response.json({ ...vehicle, photoVersion: 'replacement' }))
    .mockResolvedValueOnce(Response.json({ ...vehicle, photoVersion: null }));
  vi.stubGlobal('fetch', fetchMock);

  const photo = await bookingApi.getVehiclePhoto('token', vehicle.id);
  expect(photo).toBeInstanceOf(Blob);
  expect(photo.type).toBe('image/png');
  await expect(bookingApi.uploadVehiclePhoto('token', vehicle.id, file)).resolves.toMatchObject({
    photoVersion: 'replacement',
  });
  await expect(bookingApi.deleteVehiclePhoto('token', vehicle.id)).resolves.toMatchObject({
    photoVersion: null,
  });
  for (const [url, options] of fetchMock.mock.calls) {
    expect(new URL(String(url)).pathname).toBe('/api/v1/vehicles/9/photo');
    expect(new URL(String(url)).search).toBe('');
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer token');
  }
  expect(fetchMock.mock.calls.map(([, options]) => options?.method)).toEqual([
    'GET',
    'POST',
    'DELETE',
  ]);
  const [, upload] = fetchMock.mock.calls[1];
  expect(upload?.body).toBeInstanceOf(FormData);
  expect((upload?.body as FormData).get('file')).toBe(file);
  expect(new Headers(upload?.headers).get('Content-Type')).toBeNull();
});
