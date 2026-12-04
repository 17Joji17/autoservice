import { expect, test } from '@playwright/test';
import {
  call,
  client,
  login,
  order,
  png,
  title,
  uiLogin,
  upload,
  vehicle,
} from '../../support/api';

test(title('UI-03'), async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill('browser-admin@test.local');
  await page.getByLabel('Пароль', { exact: false }).fill('wrong-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Неверная электронная почта или пароль');
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/register');
  await expect(page.getByLabel('Имя')).toHaveAttribute('aria-required', 'true');
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page).toHaveURL(/\/register/);
  await expect(page.locator('[aria-invalid="true"]').first()).toBeVisible();
});

test(title('UI-04'), async ({ page, request }) => {
  const c = await client(request);
  const car = await vehicle(request, c.token);
  await upload(request, `/vehicles/${car.id}/photo`, c.token, png, 'car.png', 'image/png', 200);
  await uiLogin(page, c.email);
  await page.goto('/client?section=vehicles');
  const image = page.locator('.vehicle-photo img');
  await expect(image).toBeVisible();
  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0))
    .toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Toyota Camry' })).toBeVisible();
  await expect(image).toBeVisible();
  await page.goto('/profile');
  await expect(page.getByRole('main')).toContainText(c.email);
});

test(title('UI-05'), async ({ page, request }) => {
  const d = await order(request);
  const mechanic = await login(request, 'mechanic');
  const path = `/orders/${d.order.id}`;
  await call(request, 'PATCH', `${path}/works/${d.order.works[0].id}/assignee`, d.admin, {
    mechanicId: mechanic.user.id,
  });
  await call(request, 'PATCH', `${path}/status`, d.admin, { status: 'in_progress' });
  await uiLogin(page, 'browser-mechanic@test.local');
  await page.getByRole('button', { name: 'Начать работу', exact: true }).click();
  await page.getByRole('button', { name: 'Завершить работу', exact: true }).click();
  await expect
    .poll(async () => (await call(request, 'GET', path, d.admin)).works[0].status)
    .toBe('completed');
  expect(
    (await call(request, 'PATCH', `${path}/status`, d.admin, { status: 'completed' })).status,
  ).toBe('completed');
});

test(title('UI-06'), async ({ page }) => {
  for (const path of ['/client', '/inventory']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
  }
});
