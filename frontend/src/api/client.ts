export const baseUrl = (
  import.meta.env.VITE_API_BASE_URL?.trim() || 'http://localhost:8080/api/v1'
).replace(/\/+$/, '');

type ErrorResponse = {
  error?: { code?: string; message?: string };
};

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: object;
  token?: string;
  signal?: AbortSignal;
};

export type ApiResponse<T> = { data: T; headers: Headers };

export function apiRequest<T>(
  path: string,
  options: RequestOptions & { responseType: 'json-with-headers' },
): Promise<ApiResponse<T>>;
export function apiRequest(
  path: string,
  options: RequestOptions & { responseType: 'blob' },
): Promise<Blob>;
export function apiRequest<T>(path: string, options?: RequestOptions): Promise<T>;
export async function apiRequest<T>(
  path: string,
  {
    method = 'GET',
    body,
    token,
    signal,
    responseType,
  }: RequestOptions & { responseType?: 'blob' | 'json-with-headers' } = {},
): Promise<T | Blob | ApiResponse<T>> {
  const formData = body instanceof FormData ? body : undefined;
  const headers = new Headers({ Accept: responseType === 'blob' ? '*/*' : 'application/json' });
  if (body && !formData) headers.set('Content-Type', 'application/json');
  if (token) headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      cache: 'no-store',
      body: formData ?? (body && JSON.stringify(body)),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(
      0,
      'network_error',
      'Не удалось подключиться к серверу. Попробуйте ещё раз.',
    );
  }

  if (!response.ok) {
    const data: ErrorResponse | null = await response.json().catch(() => null);
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'http_error',
      data?.error?.message ?? `Ошибка запроса (HTTP ${response.status})`,
    );
  }

  try {
    if (responseType === 'blob') return await response.blob();
    const data: T = response.status === 204 ? undefined : await response.json();
    return responseType === 'json-with-headers' ? { data, headers: response.headers } : data;
  } catch {
    throw new ApiError(response.status, 'invalid_response', 'Сервер вернул некорректный ответ.');
  }
}

export function apiErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Не удалось выполнить запрос. Попробуйте ещё раз.';
  if (error.code === 'insufficient_stock')
    return 'Недостаточно запчастей на складе или превышен лимит остатка.';
  if (error.code === 'duplicate_sku') return 'Запчасть с таким артикулом уже существует.';
  if (error.code === 'active_assignments')
    return 'Сначала переназначьте незавершённые работы другому механику.';
  if (error.code === 'self_change_denied')
    return 'Нельзя отключить свою учётную запись или изменить собственную роль администратора.';
  if (error.code === 'last_admin')
    return 'В системе должен остаться хотя бы один активный администратор.';
  if (error.code === 'invalid_credentials') return 'Неверная электронная почта или пароль.';
  if (error.status === 409) return 'Эта электронная почта уже используется.';
  if (error.status === 401) return 'Сеанс завершён. Войдите снова.';
  if (error.status === 403) return 'Недостаточно прав для выполнения запроса.';
  if (error.status >= 500) return 'Сервер временно недоступен. Попробуйте ещё раз.';
  return error.message;
}
