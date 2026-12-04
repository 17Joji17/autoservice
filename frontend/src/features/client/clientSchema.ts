import { z } from 'zod';

export const clientSchema = z.object({
  name: z
    .string()
    .trim()
    .refine((value) => [...value].length >= 2, 'Имя должно содержать минимум 2 символа')
    .refine((value) => [...value].length <= 100, 'Имя слишком длинное'),

  email: z.string().trim().email('Введите корректный email').max(254, 'Email слишком длинный'),

  phone: z
    .string()
    .trim()
    .regex(/^[+\d\s()-]+$/, 'Номер содержит недопустимые символы')
    .refine((value) => {
      const digits = value.replace(/\D/g, '').length;
      return digits >= 10 && digits <= 15;
    }, 'Номер должен содержать от 10 до 15 цифр')
    .transform((value) => value.replace(/\s+/g, ' ')),
});

export type ClientFormData = z.infer<typeof clientSchema>;
