import { expect, test } from '@playwright/test';
import {
  apiURL,
  booking,
  call,
  client,
  completeOrder,
  dateAfter,
  headers,
  login,
  order,
  title,
  unique,
  vehicle,
} from '../../support/api';

test(title('API-05'), async ({ request }) => {
  const b = await booking(request, undefined, 50);
  const other = await client(request);
  const car = await vehicle(request, other.token);
  const before = await call(request, 'GET', '/notifications', other.token);
  await call(request, 'POST', '/appointments', other.token, { ...b.input, vehicleId: car.id }, 409);
  expect(await call(request, 'GET', '/appointments', other.token)).toEqual([]);
  expect(await call(request, 'GET', '/notifications', other.token)).toEqual(before);
  const alternative = (
    await call(request, 'GET', `/availability?date=${b.input.date}&serviceId=${b.service.id}`)
  ).slots.find((s: any) => s.time === b.input.time && s.bayId !== b.input.bayId);
  expect(alternative).toBeTruthy();
  await call(
    request,
    'POST',
    '/appointments',
    other.token,
    { ...b.input, ...alternative, vehicleId: car.id },
    201,
  );
  await call(request, 'POST', `/appointments/${b.appointment.id}/cancel`, b.owner.token);
  const free = (
    await call(request, 'GET', `/availability?date=${b.input.date}&serviceId=${b.service.id}`)
  ).slots;
  expect(free).toContainEqual({ time: b.input.time, bayId: b.input.bayId });
});

test(title('API-06'), async ({ request }) => {
  const b = await booking(request);
  const own = await call(
    request,
    'GET',
    `/appointments/${b.appointment.id}/availability?date=${b.input.date}`,
    b.owner.token,
  );
  expect(own.slots).toContainEqual({ time: b.input.time, bayId: b.input.bayId });
  const date = dateAfter(21);
  const slot = (
    await call(
      request,
      'GET',
      `/appointments/${b.appointment.id}/availability?date=${date}`,
      b.owner.token,
    )
  ).slots[0];
  await call(request, 'POST', `/appointments/${b.appointment.id}/reschedule`, b.owner.token, {
    date,
    ...slot,
  });
  const saved = (await call(request, 'GET', '/appointments', b.owner.token))[0];
  expect(saved.startsAt.slice(0, 10)).toBe(date);
  const free = (
    await call(request, 'GET', `/availability?date=${b.input.date}&serviceId=${b.service.id}`)
  ).slots;
  expect(free).toContainEqual({ time: b.input.time, bayId: b.input.bayId });
});

test(title('API-07'), async ({ request }) => {
  const d = await order(request);
  const part = await call(
    request,
    'POST',
    '/inventory',
    d.admin,
    { name: 'Возврат детали', sku: unique(), quantity: 3, unitPrice: 500 },
    201,
  );
  await call(
    request,
    'POST',
    `/orders/${d.order.id}/parts`,
    d.admin,
    { inventoryPartId: part.id, quantity: 2 },
    201,
  );
  await call(request, 'POST', `/appointments/${d.appointment.id}/cancel`, d.owner.token);
  expect((await call(request, 'GET', `/orders/${d.order.id}`, d.admin)).status).toBe('cancelled');
  expect((await call(request, 'GET', '/appointments', d.owner.token))[0].status).toBe('cancelled');
  await call(
    request,
    'POST',
    `/appointments/${d.appointment.id}/cancel`,
    d.owner.token,
    undefined,
    409,
  );
  expect(
    (await call(request, 'GET', '/inventory', d.admin)).find((p: any) => p.id === part.id).quantity,
  ).toBe(3);
  const movements = await call(request, 'GET', `/inventory/${part.id}/movements`, d.admin);
  expect(movements.filter((m: any) => m.orderId === d.order.id && m.quantity > 0)).toHaveLength(1);
});

test(title('API-08'), async ({ request }) => {
  const d = await booking(request);
  const admin = (await login(request)).accessToken;
  const started = Date.now();
  let o = await call(request, 'POST', '/orders', admin, { appointmentId: d.appointment.id }, 201);
  expect(Date.now() - started).toBeLessThanOrEqual(3000);
  await call(request, 'POST', '/orders', admin, { appointmentId: d.appointment.id }, 409);
  const stranger = await client(request);
  await call(request, 'GET', `/orders/${o.id}`, stranger.token, undefined, 403);
  await call(
    request,
    'POST',
    `/orders/${o.id}/works`,
    admin,
    { name: 'Дополнительная работа', quantity: 2, unitPrice: 150 },
    201,
  );
  o = await call(
    request,
    'POST',
    `/orders/${o.id}/parts`,
    admin,
    { name: 'Внешняя деталь', quantity: 2, unitPrice: 500 },
    201,
  );
  expect(o.actualTotal).toBe(3800);
  const mechanic = await login(request, 'mechanic');
  await call(request, 'PATCH', `/orders/${o.id}/status`, admin, { status: 'in_progress' });
  await call(
    request,
    'PATCH',
    `/orders/${o.id}/works/${o.works[0].id}/status`,
    mechanic.accessToken,
    { status: 'in_progress' },
    409,
  );
  expect((await call(request, 'GET', `/orders/${o.id}`, admin)).works[0].status).toBe('pending');
  await call(
    request,
    'POST',
    `/orders/${o.id}/works`,
    admin,
    { name: 'Работа после начала', quantity: 1, unitPrice: 100 },
    201,
  );
  await call(request, 'PATCH', `/orders/${o.id}/status`, admin, { status: 'completed' }, 409);
  o = await completeOrder(request, o.id, admin);
  expect(o).toMatchObject({ status: 'completed', actualTotal: 3900 });
  await call(
    request,
    'POST',
    `/orders/${o.id}/parts`,
    admin,
    { name: 'Поздняя деталь', quantity: 1, unitPrice: 1 },
    409,
  );
});

test(title('API-09'), async ({ request }) => {
  const c = await client(request);
  const a = await booking(request, c);
  const b = await booking(request, c);
  const admin = (await login(request)).accessToken;
  const mechanic = await login(request, 'mechanic');
  const oa = await call(
    request,
    'POST',
    '/orders',
    admin,
    { appointmentId: a.appointment.id },
    201,
  );
  await call(request, 'POST', '/orders', admin, { appointmentId: b.appointment.id }, 201);
  await call(request, 'PATCH', `/orders/${oa.id}/works/${oa.works[0].id}/assignee`, admin, {
    mechanicId: mechanic.user.id,
  });
  const q = encodeURIComponent(c.email);
  const first = await request.get(`${apiURL}/appointments?q=${q}&limit=1`, {
    headers: headers(admin),
  });
  expect(first.status()).toBe(200);
  expect(first.headers()['x-has-more']).toBe('true');
  expect(first.headers()['x-next-offset']).toBe('1');
  const second = await call(request, 'GET', `/appointments?q=${q}&limit=1&offset=1`, admin);
  expect((await first.json())[0].id).not.toBe(second[0].id);
  const filtered = await call(
    request,
    'GET',
    `/appointments?q=${q}&mechanicId=${mechanic.user.id}&status=created&date=${a.input.date}`,
    admin,
  );
  expect(filtered.map((x: any) => x.id)).toEqual([a.appointment.id]);
  const unassigned = await call(request, 'GET', `/orders?q=${q}&mechanicId=unassigned`, admin);
  expect(unassigned).toHaveLength(1);
  expect(unassigned[0].id).not.toBe(oa.id);
  expect(
    (await call(request, 'GET', '/orders?q=Toyota%20Camry', c.token)).map((x: any) => x.id),
  ).toContain(oa.id);
  for (const query of ['date=bad', 'status=bad', 'mechanicId=bad', 'limit=0', 'offset=-1'])
    await call(request, 'GET', `/appointments?${query}`, admin, undefined, 400);
});

test(title('API-20'), async ({ request }) => {
  const d = await order(request);
  await call(request, 'PATCH', `/orders/${d.order.id}/status`, d.admin, { status: 'in_progress' });
  await call(
    request,
    'POST',
    `/appointments/${d.appointment.id}/cancel`,
    d.owner.token,
    undefined,
    409,
  );
  await call(
    request,
    'POST',
    `/appointments/${d.appointment.id}/reschedule`,
    d.owner.token,
    { date: dateAfter(22), time: '09:00', bayId: 1 },
    409,
  );
  const current = (await call(request, 'GET', '/appointments', d.owner.token))[0];
  expect(current.startsAt).toBe(d.appointment.startsAt);
  expect(current.status).toBe('created');
  expect((await call(request, 'GET', `/orders/${d.order.id}`, d.admin)).status).toBe('in_progress');
});
