import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cases, type CaseId } from './cases';

export const apiURL = 'http://127.0.0.1:18080/api/v1';
export const password = 'browserpass123';
export const unique = () => randomUUID().replaceAll('-', '').slice(0, 16);
export const headers = (token?: string): Record<string, string> =>
  token ? { Authorization: `Bearer ${token}` } : {};
export const title = (id: CaseId) => `${id} ${cases[id].title}`;
export async function call(
  request: APIRequestContext,
  method: string,
  path: string,
  token?: string,
  data?: object,
  status = 200,
): Promise<any> {
  return test.step(`${method} ${path} → ${status}`, async () => {
    const response = await request.fetch(`${apiURL}${path}`, {
      method,
      headers: headers(token),
      data,
    });
    expect(response.status(), await response.text()).toBe(status);
    return response.status() === 204 ? undefined : response.json();
  });
}
export async function login(request: APIRequestContext, role = 'admin') {
  return call(request, 'POST', '/auth/login', undefined, {
    email: `browser-${role}@test.local`,
    password,
  });
}
export async function client(request: APIRequestContext) {
  const account = {
    name: 'Тест Клиент ' + unique(),
    email: `pw-${unique()}@test.local`,
    phone: '+79991234567',
    password,
  };
  const user = await call(request, 'POST', '/auth/register', undefined, account, 201);
  const session = await call(request, 'POST', '/auth/login', undefined, account);
  return { ...account, user, token: session.accessToken as string };
}
export async function vehicle(request: APIRequestContext, token: string) {
  return call(
    request,
    'POST',
    '/vehicles',
    token,
    { brand: 'toyota', model: 'camry', year: 2020, licensePlate: 'A123BC78' },
    201,
  );
}
export function dateAfter(days = 20) {
  return new Date(Date.now() + days * 86400000).toLocaleDateString('sv-SE', {
    timeZone: 'Europe/Moscow',
  });
}
export async function booking(
  request: APIRequestContext,
  existingClient?: Awaited<ReturnType<typeof client>>,
  days = 20,
) {
  const owner = existingClient ?? (await client(request));
  const car = await vehicle(request, owner.token);
  const service = (await call(request, 'GET', '/services')).find(
    (s: any) => s.name === 'Диагностика браузер',
  );
  const date = dateAfter(days);
  const slots = (await call(request, 'GET', `/availability?date=${date}&serviceId=${service.id}`))
    .slots;
  expect(slots.length, 'Fixture must have a free slot').toBeGreaterThan(0);
  const input = {
    vehicleId: car.id,
    serviceId: service.id,
    date,
    ...slots[0],
    problemDescription: 'Проверить автомобиль перед поездкой',
  };
  const appointment = await call(request, 'POST', '/appointments', owner.token, input, 201);
  return { owner, car, service, input, appointment };
}
export async function order(request: APIRequestContext) {
  const data = await booking(request);
  const admin = (await login(request)).accessToken;
  const result = await call(
    request,
    'POST',
    '/orders',
    admin,
    { appointmentId: data.appointment.id },
    201,
  );
  return { ...data, admin, order: result };
}
export async function completeOrder(request: APIRequestContext, id: number, admin: string) {
  const mechanic = await login(request, 'mechanic');
  let current = await call(request, 'GET', `/orders/${id}`, admin);
  for (const work of current.works) {
    await call(request, 'PATCH', `/orders/${id}/works/${work.id}/assignee`, admin, {
      mechanicId: mechanic.user.id,
    });
  }
  if (current.status === 'created')
    await call(request, 'PATCH', `/orders/${id}/status`, admin, { status: 'in_progress' });
  for (const work of current.works) {
    await call(request, 'PATCH', `/orders/${id}/works/${work.id}/status`, mechanic.accessToken, {
      status: 'in_progress',
    });
    await call(request, 'PATCH', `/orders/${id}/works/${work.id}/status`, mechanic.accessToken, {
      status: 'completed',
    });
  }
  return call(request, 'PATCH', `/orders/${id}/status`, admin, { status: 'completed' });
}
export const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNwaPgPAALDAcBv0mA2AAAAAElFTkSuQmCC',
  'base64',
);
export const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
export async function upload(
  request: APIRequestContext,
  path: string,
  token: string,
  buffer: Buffer,
  name: string,
  mimeType: string,
  status = 201,
) {
  const response = await request.post(apiURL + path, {
    headers: headers(token),
    multipart: { file: { name, mimeType, buffer } },
  });
  expect(response.status(), await response.text()).toBe(status);
  return response.json();
}
export async function uiLogin(page: Page, email: string) {
  await page.goto('/');
  await page.evaluate(() => sessionStorage.removeItem('autoservice-access-token'));
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль', { exact: false }).fill(password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/(client|admin|reports|mechanic|reception)(\?|$)/);
}
