import { describe, expect, it } from 'vitest';
import { registerSchema } from './registerSchema';

const client = { name: 'Иван', email: 'ivan@example.com', phone: '+79991234567' };
describe('registration password limits', () => {
  it.each([
    ['a'.repeat(7), false],
    ['a'.repeat(8), true],
    ['a'.repeat(72), true],
    ['a'.repeat(73), false],
    ['я'.repeat(4), false],
    ['я'.repeat(7), false],
    ['пароль12', true],
    ['🚗'.repeat(4), false],
    ['🚗'.repeat(8), true],
    ['🚗'.repeat(18), true],
    ['🚗'.repeat(18) + 'a', false],
    ['e\u0301'.repeat(4), true],
    ['я'.repeat(36), true],
    ['я'.repeat(36) + 'a', false],
  ] as const)('validates Unicode code points and UTF-8 bytes for %s', (password, valid) => {
    expect(
      registerSchema.safeParse({ ...client, password, confirmPassword: password }).success,
    ).toBe(valid);
  });
});
it('preserves leading and trailing spaces in accepted passwords', () => {
  const password = ' abcdef ';
  expect(registerSchema.parse({ ...client, password, confirmPassword: password }).password).toBe(
    password,
  );
});
