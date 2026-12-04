import { expect, test } from '@playwright/test';
import {
  apiURL,
  call,
  client,
  completeOrder,
  headers,
  order,
  pdf,
  png,
  title,
  upload,
  vehicle,
} from '../../support/api';

test(title('API-04'), async ({ request }) => {
  const c = await client(request);
  const car = await vehicle(request, c.token);
  expect(car).toMatchObject({ brand: 'Toyota', model: 'Camry', photoVersion: null });
  const changed = await call(request, 'PATCH', `/vehicles/${car.id}`, c.token, {
    ...car,
    year: 2021,
  });
  expect(changed.year).toBe(2021);
  const path = `/vehicles/${car.id}/photo`;
  const saved = await upload(request, path, c.token, png, 'car.png', 'image/png', 200);
  expect(saved.photoVersion).toBeTruthy();
  const response = await request.get(apiURL + path, { headers: headers(c.token) });
  expect(response.status()).toBe(200);
  expect(await response.body()).toEqual(png);
  expect(response.headers()['cache-control']).toContain('private');
  await call(request, 'GET', path, undefined, undefined, 401);
  const other = await client(request);
  await call(request, 'GET', path, other.token, undefined, 404);
  await call(request, 'PATCH', `/vehicles/${car.id}`, other.token, { ...car, year: 2022 }, 404);
  await upload(request, path, c.token, png.subarray(0, 40), 'broken.png', 'image/png', 422);
  await upload(request, path, c.token, pdf, 'wrong.pdf', 'application/pdf', 422);
  await upload(
    request,
    path,
    c.token,
    Buffer.alloc(5 * 1024 * 1024 + 1),
    'big.png',
    'image/png',
    422,
  );
  expect((await call(request, 'GET', '/vehicles', c.token))[0].photoVersion).toBe(
    saved.photoVersion,
  );
  expect((await call(request, 'DELETE', path, c.token)).photoVersion).toBeNull();
  await call(request, 'GET', path, c.token, undefined, 404);
});

test(title('API-15'), async ({ request }) => {
  const d = await order(request);
  const path = `/orders/${d.order.id}/attachments`;
  const saved = await upload(request, path, d.admin, pdf, 'diagnostic.pdf', 'application/pdf');
  const file = `${path}/${saved.id}`;
  const response = await request.get(apiURL + file, { headers: headers(d.owner.token) });
  expect(response.status()).toBe(200);
  expect(await response.body()).toEqual(pdf);
  await call(request, 'GET', file, undefined, undefined, 401);
  const other = await client(request);
  await call(request, 'GET', file, other.token, undefined, 403);
  await upload(
    request,
    path,
    d.admin,
    Buffer.from('not an image'),
    'wrong.exe',
    'application/octet-stream',
    422,
  );
  await upload(
    request,
    path,
    d.admin,
    Buffer.alloc(10 * 1024 * 1024 + 1),
    'big.pdf',
    'application/pdf',
    422,
  );
  expect((await call(request, 'GET', `/orders/${d.order.id}`, d.admin)).attachments).toHaveLength(
    1,
  );
  await completeOrder(request, d.order.id, d.admin);
  await upload(request, path, d.admin, pdf, 'late.pdf', 'application/pdf', 409);
  await call(request, 'DELETE', file, d.admin, undefined, 204);
  await call(request, 'GET', file, d.owner.token, undefined, 404);
});

test(title('API-16'), async ({ request }) => {
  const d = await order(request);
  const photoPath = `/vehicles/${d.car.id}/photo`;
  const saved = await upload(
    request,
    photoPath,
    d.owner.token,
    png,
    'original.png',
    'image/png',
    200,
  );
  const control = 'http://127.0.0.1:18080/__test/storage-failure';
  expect((await request.post(control, { data: { enabled: true } })).status()).toBe(204);
  try {
    await upload(
      request,
      `/orders/${d.order.id}/attachments`,
      d.admin,
      pdf,
      'failed.pdf',
      'application/pdf',
      503,
    );
    await upload(request, photoPath, d.owner.token, png, 'replacement.png', 'image/png', 503);
  } finally {
    expect((await request.post(control, { data: { enabled: false } })).status()).toBe(204);
  }
  expect((await call(request, 'GET', `/orders/${d.order.id}`, d.admin)).attachments).toEqual([]);
  expect((await call(request, 'GET', '/vehicles', d.owner.token))[0].photoVersion).toBe(
    saved.photoVersion,
  );
  const response = await request.get(apiURL + photoPath, { headers: headers(d.owner.token) });
  expect(response.status()).toBe(200);
  expect(await response.body()).toEqual(png);
});
