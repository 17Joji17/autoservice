import { z } from 'zod';
import { moscowDate } from './bookingDetails';

export const bookingSlotSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Укажите дату')
    .refine((value) => value >= moscowDate(), 'Дата не может быть в прошлом'),
  slot: z.string().min(1, 'Выберите время и пост'),
});

export const appointmentSchema = bookingSlotSchema.extend({
  vehicleId: z.string().min(1, 'Выберите автомобиль'),
  serviceId: z.string().min(1, 'Выберите услугу'),
  problemDescription: z
    .string()
    .trim()
    .refine((value) => [...value].length >= 10, 'Опишите проблему (минимум 10 символов)')
    .refine((value) => [...value].length <= 500, 'Описание не должно превышать 500 символов'),
});

export type BookingSlotFormData = z.infer<typeof bookingSlotSchema>;
export type AppointmentFormData = z.infer<typeof appointmentSchema>;
