import { describe, expect, it } from 'vitest';
import { serviceSchema, staffSchema } from './adminSchemas';

const service = {
  name: 'Диагностика',
  description: '',
  price: '1250,50',
  durationMinutes: '540',
  isAvailable: false,
};

const staff = {
  name: 'Иван Механик',
  email: 'mechanic@example.com',
  phone: '+7\u202f999\u00a0123-45-67',
  password: 'password123',
  confirmPassword: 'password123',
};

describe('admin forms', () => {
  it('accepts a hidden service with no description and enforces the backend limits', () => {
    expect(serviceSchema.parse(service)).toEqual(service);
    expect(serviceSchema.safeParse({ ...service, durationMinutes: '541' }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...service, price: '0' }).success).toBe(false);
    expect(serviceSchema.safeParse({ ...service, price: '10000000,01' }).success).toBe(false);
  });

  it('accepts each staff role and normalizes contact data', () => {
    for (const role of ['master', 'mechanic', 'admin']) {
      expect(staffSchema.parse({ ...staff, role })).toMatchObject({
        role,
        phone: '+7 999 123-45-67',
      });
    }
    expect(staffSchema.safeParse({ ...staff, role: 'client' }).success).toBe(false);
  });

  it.each([
    ['Иван', false],
    ['пароль12', true],
    ['я'.repeat(36), true],
    ['я'.repeat(37), false],
  ] as const)('shares the Unicode and UTF-8 limits for staff creation (%s)', (password, valid) => {
    expect(
      staffSchema.safeParse({
        ...staff,
        role: 'mechanic',
        password,
        confirmPassword: password,
      }).success,
    ).toBe(valid);
  });

  it('keeps password confirmation for staff creation', () => {
    expect(
      staffSchema.safeParse({ ...staff, role: 'master', confirmPassword: 'different' }).success,
    ).toBe(false);
  });
});
