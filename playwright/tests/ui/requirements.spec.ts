import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { title } from '../../support/api';

async function login(page: Page, email: string) {
  await page.goto('/');
  await page.evaluate(() => sessionStorage.removeItem('autoservice-access-token'));
  await page.goto('/login');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль', { exact: false }).fill('browserpass123');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL(/\/(client|admin|reports)(\?|$)/);
}

test(title('UI-01'), async ({ page }) => {
  const email = `browser-${Date.now()}-${Math.random().toString(36).slice(2)}@test.local`;
  await page.goto('/register');
  await page.getByLabel('Имя').fill('Иван Браузер');
  await page.getByLabel('Телефон').fill('+79991234567');
  await page.getByLabel('Электронная почта').fill(email);
  await page.getByLabel('Пароль', { exact: false }).first().fill('browserpass123');
  await page.getByLabel('Подтверждение пароля').fill('browserpass123');
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page.getByRole('heading', { name: 'Вход', exact: false })).toBeVisible();
  await login(page, email);
  await page.goto('/client?section=vehicles');
  await page.getByRole('button', { name: /Добавить автомобиль/ }).click();
  await page.getByLabel('Марка').fill('toyota');
  await page.getByLabel('Модель').fill('camry');
  await page.getByLabel('Год выпуска').fill('2020');
  await page.getByLabel('Государственный номер').fill('A123BC78');
  await page
    .getByRole('button', { name: /Сохранить автомобиль|Добавить автомобиль/ })
    .last()
    .click();
  await expect(page.getByRole('heading', { name: 'Toyota Camry' })).toBeVisible();
  await page.goto('/client?section=appointments&new=1');
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page
    .getByRole('radio')
    .filter({ hasNot: page.locator('[disabled]') })
    .first()
    .check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  const date = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 10);
  await page.getByLabel('Дата обслуживания').fill(date);
  await page.getByRole('radio').first().check();
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByLabel('Описание проблемы').fill('Проверить автомобиль перед поездкой');
  await page
    .getByRole('button', { name: /Создать запись|Записаться|Подтвердить запись/ })
    .last()
    .click();
  await expect(page.getByRole('button', { name: 'Отменить запись', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Перенести', exact: true }).click();
  await page
    .getByLabel('Новая дата')
    .fill(new Date(Date.now() + 86400000 * 4).toISOString().slice(0, 10));
  await page.getByRole('radio').first().check();
  await page
    .getByRole('button', { name: /Сохранить перенос|Перенести запись|Сохранить изменения/ })
    .last()
    .click();
  page.once('dialog', (d) => d.accept());
  await page.getByRole('button', { name: 'Отменить запись', exact: true }).click();
  await expect(page.getByText('Отменена', { exact: true })).toBeVisible();
  await page.goto('/notifications');
  await expect(page.getByRole('heading', { name: /Запись отменена/ })).toBeVisible();
  const notice = page.getByRole('heading', { name: /Запись отменена/ }).locator('..');
  await notice.getByRole('button', { name: 'Прочитано', exact: true }).click();
  await expect(notice.getByRole('button', { name: 'Прочитано', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Запись отменена/ })).not.toContainText('Новое');
  await expect(page.locator('body')).toHaveCSS('overflow-x', /visible|hidden|clip/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test(title('UI-02'), async ({ page }) => {
  await login(page, 'browser-admin@test.local');
  await page.goto('/inventory');
  await page.getByLabel('Название', { exact: false }).fill('Фильтр браузер');
  await page.getByLabel('Артикул').fill(`B-${Date.now()}`);
  await page.getByLabel('Начальный остаток').fill('5');
  await page.getByLabel('Цена за единицу').fill('500');
  await page.getByRole('button', { name: 'Добавить запчасть', exact: true }).click();
  await expect(
    page.getByRole('cell', { name: 'Фильтр браузер', exact: true }).last(),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.goto('/reports');
  await expect(page.getByRole('heading', { name: 'Выручка', exact: true })).toBeVisible();
  await page.goto('/login');
  // A fresh context is unnecessary: login replaces the existing session.
  await login(page, 'browser-manager@test.local');
  await expect(page).toHaveURL(/\/reports/);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: /Доступ|403|прав/i })).toBeVisible();
});
