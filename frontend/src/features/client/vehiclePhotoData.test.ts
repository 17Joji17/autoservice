import { afterEach, expect, it, vi } from 'vitest';
import { createVehiclePhotoCache, validateVehiclePhoto } from './vehiclePhotoData';

afterEach(() => vi.unstubAllGlobals());

it('rejects unsupported and oversized files without decoding them', async () => {
  const decode = vi.fn();
  vi.stubGlobal('createImageBitmap', decode);
  expect(await validateVehiclePhoto(new File(['gif'], 'a.gif', { type: 'image/gif' }))).toMatch(
    /JPEG или PNG/,
  );
  const oversized = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'big.png', {
    type: 'image/png',
  });
  expect(await validateVehiclePhoto(oversized)).toMatch(/5 МиБ/);
  expect(decode).not.toHaveBeenCalled();
});

it.each([
  [12_001, 1],
  [8000, 5001],
])('rejects an oversized image %sx%s', async (width, height) => {
  const close = vi.fn();
  vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width, height, close }));
  expect(await validateVehiclePhoto(new File(['png'], 'a.png', { type: 'image/png' }))).toMatch(
    /40 Мп/,
  );
  expect(close).toHaveBeenCalledOnce();
});

it('accepts a JPEG with exactly 5 MiB and 40 megapixels', async () => {
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn().mockResolvedValue({ width: 8000, height: 5000, close: vi.fn() }),
  );
  expect(
    await validateVehiclePhoto(
      new File([new Uint8Array(5 * 1024 * 1024)], 'a.jpg', { type: 'image/jpeg' }),
    ),
  ).toBe('');
});

it('shares a fetch per photo version, invalidates a replaced photo and skips a removed photo', async () => {
  const first = new Blob(['first']);
  const second = new Blob(['second']);
  const fetchPhoto = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const cache = createVehiclePhotoCache(fetchPhoto);
  const vehicle = { id: 1, photoVersion: 'first' };
  const pending = cache.load(vehicle);
  expect(cache.load(vehicle)).toBe(pending);
  await expect(pending).resolves.toBe(first);
  await expect(cache.load({ ...vehicle, photoVersion: 'new' })).resolves.toBe(second);
  cache.retain([]);
  expect(cache.load({ ...vehicle, photoVersion: null })).toBeUndefined();
  expect(fetchPhoto.mock.calls).toEqual([[1], [1]]);
});
