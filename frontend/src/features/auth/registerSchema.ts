import { z } from 'zod';

import { clientSchema } from '../client/clientSchema';

export const registerSchema = clientSchema
  .extend({
    password: z.string().superRefine((value, context) => {
      const bytes = new TextEncoder().encode(value).length;
      if ([...value].length < 8)
        context.addIssue({
          code: 'custom',
          message:
            'Пароль слишком короткий. Используйте не менее 8 символов (кодовых точек Unicode).',
        });
      if (bytes > 72)
        context.addIssue({
          code: 'custom',
          message: 'Пароль слишком длинный. Сократите его до 72 байт.',
        });
    }),
    confirmPassword: z.string().min(1, 'Подтвердите пароль'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Пароли не совпадают',
    path: ['confirmPassword'],
  });

export type RegisterFormData = z.infer<typeof registerSchema>;
