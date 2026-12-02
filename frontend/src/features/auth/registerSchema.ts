import { z } from 'zod';

import { clientSchema } from '../client/clientSchema';

export const registerSchema = clientSchema
  .extend({
    password: z.string().refine((value) => {
      const bytes = new TextEncoder().encode(value).length;
      return bytes >= 8 && bytes <= 72;
    }, 'Пароль должен содержать от 8 до 72 байт'),
    confirmPassword: z.string().min(1, 'Подтвердите пароль'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Пароли не совпадают',
    path: ['confirmPassword'],
  });

export type RegisterFormData = z.infer<typeof registerSchema>;
