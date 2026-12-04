// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import Input from './Input';
afterEach(cleanup);
it('announces mandatory form fields and leaves optional photos optional', () => {
  render(
    <>
      <Input name="name" label="Имя" />
      <Input label="Фото" type="file" />
      <Input name="q" label="Поиск" required={false} />
    </>,
  );
  expect(screen.getByLabelText(/Имя/).hasAttribute('required')).toBe(true);
  expect(screen.getByLabelText(/Имя/).getAttribute('aria-required')).toBe('true');
  expect(screen.getByLabelText('Фото').hasAttribute('required')).toBe(false);
  expect(screen.getByLabelText('Поиск').hasAttribute('required')).toBe(false);
});
