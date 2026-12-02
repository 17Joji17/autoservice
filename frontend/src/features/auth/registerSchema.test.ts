import { describe, expect, it } from 'vitest';
import { registerSchema } from './registerSchema';

const client = { name: 'Иван', email: 'ivan@example.com', phone: '+79991234567' };
describe('registration password byte limits', () => {
  it.each([
    ['a'.repeat(7), false],
    ['a'.repeat(8), true],
    ['a'.repeat(72), true],
    ['a'.repeat(73), false],
    ['я'.repeat(3), false],
    ['я'.repeat(4), true],
    ['я'.repeat(36), true],
    ['я'.repeat(36) + 'a', false],
  ] as const)('validates UTF-8 bytes for %s', (password, valid) => {
    expect(
      registerSchema.safeParse({ ...client, password, confirmPassword: password }).success,
    ).toBe(valid);
  });
});
