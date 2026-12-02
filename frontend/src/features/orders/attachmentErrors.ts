import { ApiError, apiErrorMessage } from '../../api/client';

export function attachmentErrorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'attachment_limit') return 'В заказе может быть не больше 10 вложений.';
    if (error.code === 'order_locked') return 'Вложения можно изменять только в открытом заказе.';
    if (error.code === 'storage_unavailable' || error.status === 503) {
      return 'Файловое хранилище временно недоступно. Попробуйте ещё раз.';
    }
    if (error.status === 404) return 'Файл или заказ больше недоступен. Обновите заказ.';
    if (error.status === 409)
      return 'Данные заказа изменились. Обновите заказ и повторите действие.';
    if (error.status === 422 || error.code === 'invalid_file') {
      return 'Сервер отклонил файл. Проверьте формат, имя и размер.';
    }
  }
  return apiErrorMessage(error);
}
