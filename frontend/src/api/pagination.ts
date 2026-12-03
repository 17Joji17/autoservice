import { ApiError, apiRequest } from './client';

export type Page<T> = { items: T[]; nextOffset: number | null };
export const pageSize = 25;

function readInteger(raw: string | null) {
  return raw && /^\d+$/.test(raw) ? Number(raw) : NaN;
}

export async function fetchPage<T>(
  path: '/appointments' | '/orders',
  token: string,
  signal: AbortSignal,
  offset: number,
  filters: Record<string, string | undefined>,
): Promise<Page<T>> {
  const query = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
  const { data, headers } = await apiRequest<T[]>(`${path}?${query}`, {
    token,
    signal,
    responseType: 'json-with-headers',
  });
  const hasMore = headers.get('X-Has-More');
  const limit = readInteger(headers.get('X-Page-Limit'));
  const serverOffset = readInteger(headers.get('X-Page-Offset'));
  const next = readInteger(headers.get('X-Next-Offset'));
  if (
    !Array.isArray(data) ||
    limit < 1 ||
    limit > 200 ||
    !Number.isInteger(limit) ||
    serverOffset !== offset ||
    (hasMore !== 'true' && hasMore !== 'false') ||
    (hasMore === 'true' && (next !== offset + limit || next > 2_147_483_647))
  ) {
    throw new ApiError(200, 'invalid_pagination', 'Сервер вернул некорректные данные о страницах.');
  }
  return { items: data, nextOffset: hasMore === 'true' ? next : null };
}

export function appendPage<T extends { id: number }>(previous: Page<T>, next: Page<T>): Page<T> {
  const byId = new Map(previous.items.map((item) => [item.id, item]));
  for (const item of next.items) if (!byId.has(item.id)) byId.set(item.id, item);
  return { items: [...byId.values()], nextOffset: next.nextOffset };
}
