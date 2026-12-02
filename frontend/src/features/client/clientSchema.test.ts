import { describe, expect, it } from 'vitest';

import { clientSchema } from './clientSchema';

const profile = { name: 'Иван Петров', email: 'ivan@example.com' };

describe('clientSchema', () => {
  it('normalizes copied phone separators before sending the profile', () => {
    expect(clientSchema.parse({ ...profile, phone: '+7\u202f(999)\u00a0123-45-67' })).toEqual({
      ...profile,
      phone: '+7 (999) 123-45-67',
    });
  });

  it('still rejects phones containing unsupported characters', () => {
    expect(clientSchema.safeParse({ ...profile, phone: '+7 (999) 123-45-67 ext' }).success).toBe(
      false,
    );
  });
});
