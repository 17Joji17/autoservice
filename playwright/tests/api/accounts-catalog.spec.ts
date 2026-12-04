import { expect, test } from '@playwright/test';
import {
  apiURL,
  call,
  client,
  headers,
  login,
  order,
  password,
  title,
  unique,
  vehicle,
} from '../../support/api';

test(title('API-01'), async ({ request }) => {
  const c = await client(request);
  await call(request, 'POST', '/auth/register', undefined, c, 409);
  await call(
    request,
    'POST',
    '/auth/login',
    undefined,
    { email: c.email, password: 'wrong-password' },
    401,
  );
  await call(request, 'GET', '/me', undefined, undefined, 401);
  await call(request, 'GET', '/me', 'invalid.jwt', undefined, 401);
  expect((await call(request, 'GET', '/me', c.token)).id).toBe(c.user.id);
});

test(title('API-02'), async ({ request }) => {
  const c = await client(request);
  const profile = { name: 'Иван Обновлённый', email: c.email, phone: '+79991234569' };
  await call(request, 'PATCH', '/me', c.token, profile);
  expect(await call(request, 'GET', '/me', c.token)).toMatchObject(profile);
  for (const [value, status] of [
    ['1234567', 422],
    ['пароль12', 201],
    ['я'.repeat(36), 201],
    ['я'.repeat(37), 422],
  ] as const) {
    await call(
      request,
      'POST',
      '/auth/register',
      undefined,
      { name: 'Unicode Клиент', email: unique() + '@test.local', phone: c.phone, password: value },
      status,
    );
  }
});

test(title('API-03'), async ({ request }) => {
  const admin = (await login(request)).accessToken;
  const category = await call(
    request,
    'POST',
    '/service-categories',
    admin,
    { name: 'Раздел ' + unique(), description: 'Диагностика электронных систем' },
    201,
  );
  await call(
    request,
    'POST',
    '/service-categories',
    admin,
    { name: category.name.toUpperCase(), description: '' },
    409,
  );
  const input = {
    name: 'Услуга ' + unique(),
    description: 'Компьютерная диагностика',
    price: 1800,
    durationMinutes: 60,
    categoryId: category.id,
  };
  const service = await call(request, 'POST', '/services', admin, input, 201);
  const renamed = 'Новый раздел ' + unique();
  await call(request, 'PATCH', `/service-categories/${category.id}`, admin, {
    name: renamed,
    description: 'Обновлённое описание',
  });
  const { categoryId: _, ...update } = input;
  const saved = await call(request, 'PATCH', `/services/${service.id}`, admin, {
    ...update,
    price: 1900,
  });
  expect(saved).toMatchObject({ categoryId: category.id, categoryName: renamed, price: 1900 });
  await call(request, 'PATCH', `/services/${service.id}`, admin, { ...update, isAvailable: false });
  expect((await call(request, 'GET', '/services')).some((s: any) => s.id === service.id)).toBe(
    false,
  );
  expect(
    (await call(request, 'GET', '/admin/services', admin)).find((s: any) => s.id === service.id),
  ).toMatchObject({ isAvailable: false });
});

test(title('API-14'), async ({ request }) => {
  const data = await order(request);
  const account = {
    name: 'Временный Механик',
    email: unique() + '@test.local',
    phone: '+79991234567',
    password,
    role: 'mechanic',
  };
  const staff = await call(request, 'POST', '/staff', data.admin, account, 201);
  const session = await call(request, 'POST', '/auth/login', undefined, account);
  const workPath = `/orders/${data.order.id}/works/${data.order.works[0].id}/assignee`;
  await call(request, 'PATCH', workPath, data.admin, { mechanicId: staff.id });
  const update = {
    name: account.name,
    email: account.email,
    phone: account.phone,
    role: account.role,
    isActive: false,
  };
  await call(request, 'PATCH', `/staff/${staff.id}`, data.admin, update, 409);
  await call(request, 'PATCH', workPath, data.admin, { mechanicId: null });
  await call(request, 'PATCH', `/staff/${staff.id}`, data.admin, update);
  await call(request, 'GET', '/me', session.accessToken, undefined, 401);
  await call(request, 'POST', '/auth/login', undefined, account, 401);
  const admin = await call(request, 'GET', '/me', data.admin);
  await call(
    request,
    'PATCH',
    `/staff/${admin.id}`,
    data.admin,
    { ...admin, isActive: false },
    409,
  );
  expect(
    (await call(request, 'GET', '/staff?role=mechanic', data.admin)).some(
      (s: any) => s.id === staff.id,
    ),
  ).toBe(false);
});

test(title('API-17'), async ({ request }) => {
  const admin = (await login(request)).accessToken;
  const input = {
    name: 'Я'.repeat(134) + unique(),
    description: 'я'.repeat(1000),
    price: 1,
    durationMinutes: 30,
  };
  await call(request, 'POST', '/services', admin, input, 201);
  for (const change of [
    { name: 'я'.repeat(151) },
    { description: 'я'.repeat(1001) },
    { price: 0 },
    { durationMinutes: 541 },
  ]) {
    await call(request, 'POST', '/services', admin, { ...input, ...change }, 422);
  }
});

test(title('API-19'), async ({ request }) => {
  const master = (await login(request, 'master')).accessToken;
  const manager = (await login(request, 'manager')).accessToken;
  const mechanic = (await login(request, 'mechanic')).accessToken;
  const c = await client(request);
  await call(request, 'GET', '/inventory', master);
  await call(request, 'POST', '/services', master, {}, 403);
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Moscow' });
  await call(request, 'GET', `/reports?from=${today}&to=${today}`, manager);
  await call(request, 'GET', '/inventory', manager, undefined, 403);
  await call(request, 'GET', '/staff', manager, undefined, 403);
  await call(request, 'GET', '/inventory', mechanic, undefined, 403);
  await call(request, 'POST', '/orders', mechanic, {}, 403);
  await call(request, 'POST', '/service-categories', c.token, {}, 403);
});
