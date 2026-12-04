import { z } from 'zod';
import { registerSchema } from '../auth/registerSchema';

export const staffRoles = ['master', 'mechanic', 'admin', 'manager'] as const;

export const staffSchema = registerSchema.safeExtend({
  role: z.enum(staffRoles),
});

export type StaffFormValues = z.infer<typeof staffSchema>;

export const serviceSchema = z.object({
  name: z
    .string()
    .trim()
    .refine((value) => [...value].length >= 2, 'Введите название минимум из 2 символов')
    .refine((value) => [...value].length <= 150, 'Название слишком длинное'),
  description: z
    .string()
    .trim()
    .refine((value) => [...value].length <= 1000, 'Описание слишком длинное'),
  price: z
    .string()
    .trim()
    .regex(/^\d+([.,]\d{1,2})?$/, 'Введите корректную цену')
    .refine((value) => {
      const price = Number(value.replace(',', '.'));
      return price > 0 && price <= 10_000_000;
    }, 'Цена должна быть от 0,01 до 10 000 000 ₽'),
  durationMinutes: z
    .string()
    .trim()
    .regex(/^[1-9]\d*$/, 'Введите целое количество минут')
    .refine((value) => Number(value) <= 540, 'Продолжительность не должна превышать 540 минут'),
  isAvailable: z.boolean(),
});

export type ServiceFormValues = z.infer<typeof serviceSchema>;
