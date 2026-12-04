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
} from '../../support/api';

test(title('API-10'), async ({ request }) => {
  const admin = (await login(request)).accessToken;
  const input = { name: 'Фильтр', sku: 'sku-' + unique(), quantity: 2, unitPrice: 500 };
  const part = await call(request, 'POST', '/inventory', admin, input, 201);
  await call(request, 'POST', '/inventory', admin, { ...input, sku: input.sku.toUpperCase() }, 409);
  await call(request, 'POST', `/inventory/${part.id}/movements`, admin, {
    quantity: 3,
    note: 'Поставка деталей',
  });
  expect(
    (
      await call(request, 'POST', `/inventory/${part.id}/movements`, admin, {
        quantity: -2,
        note: 'Списание деталей',
      })
    ).quantity,
  ).toBe(3);
  await call(
    request,
    'POST',
    `/inventory/${part.id}/movements`,
    admin,
    { quantity: -4, note: 'Невозможное списание' },
    409,
  );
  expect(
    (await call(request, 'GET', '/inventory', admin)).find((p: any) => p.id === part.id).quantity,
  ).toBe(3);
  const journal = await call(request, 'GET', `/inventory/${part.id}/movements`, admin);
  expect(journal.map((m: any) => m.quantity)).toEqual([-2, 3, 2]);
});

test(title('API-11'), async ({ request }) => {
  const a = await order(request);
  const b = await order(request);
  const part = await call(
    request,
    'POST',
    '/inventory',
    a.admin,
    { name: 'Последняя деталь', sku: unique(), quantity: 1, unitPrice: 500 },
    201,
  );
  const responses = await Promise.all(
    [a, b].map((d) =>
      request.post(`${apiURL}/orders/${d.order.id}/parts`, {
        headers: headers(d.admin),
        data: { inventoryPartId: part.id, quantity: 1 },
      }),
    ),
  );
  expect(responses.map((r) => r.status()).sort()).toEqual([201, 409]);
  expect(
    (await call(request, 'GET', '/inventory', a.admin)).find((p: any) => p.id === part.id).quantity,
  ).toBe(0);
  const orders = await Promise.all(
    [a, b].map((d) => call(request, 'GET', `/orders/${d.order.id}`, d.admin)),
  );
  expect(
    orders.reduce(
      (sum, o) => sum + o.parts.filter((p: any) => p.inventoryPartId === part.id).length,
      0,
    ),
  ).toBe(1);
  const journal = await call(request, 'GET', `/inventory/${part.id}/movements`, a.admin);
  expect(journal.filter((m: any) => m.quantity < 0)).toHaveLength(1);
});

test(title('API-12'), async ({ request }) => {
  const manager = (await login(request, 'manager')).accessToken;
  const today = dateAfter(0);
  const path = `/reports?from=${today}&to=${today}`;
  const before = await call(request, 'GET', path, manager);
  const d = await order(request);
  await completeOrder(request, d.order.id, d.admin);
  const after = await call(request, 'GET', path, manager);
  expect(after.completedOrders - before.completedOrders).toBe(1);
  expect(after.revenue - before.revenue).toBe(2500);
  expect(after.popularServices.some((s: any) => s.serviceId === d.service.id)).toBe(true);
  await call(request, 'GET', `/reports?from=${dateAfter(1)}&to=${today}`, manager, undefined, 422);
  await call(request, 'GET', path, d.owner.token, undefined, 403);
});

test(title('API-13'), async ({ request }) => {
  const d = await booking(request);
  const admin = (await login(request)).accessToken;
  await call(request, 'PATCH', `/appointments/${d.appointment.id}/status`, admin, {
    status: 'confirmed',
  });
  const date = dateAfter(23);
  const slot = (
    await call(
      request,
      'GET',
      `/appointments/${d.appointment.id}/availability?date=${date}`,
      d.owner.token,
    )
  ).slots[0];
  await call(request, 'POST', `/appointments/${d.appointment.id}/reschedule`, d.owner.token, {
    date,
    ...slot,
  });
  const o = await call(request, 'POST', '/orders', admin, { appointmentId: d.appointment.id }, 201);
  await call(request, 'PATCH', `/orders/${o.id}/status`, admin, { status: 'in_progress' });
  await call(request, 'PATCH', `/orders/${o.id}/status`, admin, { status: 'cancelled' });
  const items = await call(request, 'GET', '/notifications', d.owner.token);
  for (const message of [
    'Запись создана',
    'Запись подтверждена',
    'Запись перенесена',
    'Запись отменена',
    'Заказ создан',
    'Заказ принят в работу',
    'Заказ отменён',
  ]) {
    expect(
      items.some((n: any) => n.message.startsWith(message)),
      message,
    ).toBe(true);
  }
  const other = await client(request);
  expect(await call(request, 'GET', '/notifications', other.token)).toEqual([]);
  const path = `/notifications/${items[0].id}/read`;
  await call(request, 'PATCH', path, other.token, undefined, 404);
  expect(items[0].readAt).toBeNull();
  await call(request, 'PATCH', path, d.owner.token, undefined, 204);
  const first = (await call(request, 'GET', '/notifications', d.owner.token))[0];
  expect(first.readAt).toBeTruthy();
  await call(request, 'PATCH', path, d.owner.token, undefined, 204);
  expect((await call(request, 'GET', '/notifications', d.owner.token))[0].readAt).toBe(
    first.readAt,
  );
});

test(title('API-18'), async ({ request }, info) => {
  const clients = [];
  for (let i = 0; i < 20; i++) clients.push(await client(request));
  const durations: number[] = [];
  await Promise.all(
    clients.map(async (c) => {
      for (let i = 0; i < 10; i++) {
        const start = performance.now();
        const r = await request.get(`${apiURL}/appointments`, { headers: headers(c.token) });
        expect(r.status()).toBe(200);
        expect(await r.json()).toEqual([]);
        durations.push(performance.now() - start);
      }
    }),
  );
  durations.sort((a, b) => a - b);
  const p95 = durations[Math.ceil(durations.length * 0.95) - 1];
  await info.attach('20-users-read-results', {
    body: JSON.stringify(
      {
        users: 20,
        requests: durations.length,
        p95Ms: p95,
        dataset: 'new clients with empty appointment lists',
      },
      null,
      2,
    ),
    contentType: 'application/json',
  });
  expect(p95).toBeLessThanOrEqual(2000);
});
