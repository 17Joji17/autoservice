import { afterEach, expect, it, vi } from 'vitest';
import { bookingApi } from './booking';
import { ordersApi } from './orders';
import { appendPage, pageSize } from './pagination';

afterEach(() => vi.unstubAllGlobals());

function page(offset: number, hasMore: boolean, items: { id: number }[]) {
  return Response.json(items, {
    headers: {
      'X-Page-Limit': String(pageSize),
      'X-Page-Offset': String(offset),
      'X-Has-More': String(hasMore),
      ...(hasMore && { 'X-Next-Offset': String(offset + pageSize) }),
    },
  });
}

it('reads the next offset from headers and carries appointment filters to the next page', async () => {
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(page(0, true, [{ id: 3 }]))
    .mockResolvedValueOnce(page(pageSize, false, [{ id: 2 }]));
  vi.stubGlobal('fetch', fetchMock);
  const signal = new AbortController().signal;
  const filters = { status: 'confirmed', date: '2027-01-15' } as const;
  const first = await bookingApi.listAppointments('jwt', signal, 0, filters);
  expect(first).toEqual({ items: [{ id: 3 }], nextOffset: pageSize });
  await expect(
    bookingApi.listAppointments('jwt', signal, first.nextOffset!, filters),
  ).resolves.toEqual({ items: [{ id: 2 }], nextOffset: null });
  for (const [index, [url, options]] of fetchMock.mock.calls.entries()) {
    expect(Object.fromEntries(new URL(String(url)).searchParams)).toEqual({
      limit: String(pageSize),
      offset: String(index * pageSize),
      ...filters,
    });
    expect(options?.signal).toBe(signal);
  }
});

it('rejects invalid continuation headers and preserves HTTP errors on the next page', async () => {
  const invalid = page(0, true, []);
  invalid.headers.set('X-Next-Offset', '0');
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(invalid)
    .mockResolvedValueOnce(Response.json({}, { status: 503 }));
  vi.stubGlobal('fetch', fetchMock);
  const signal = new AbortController().signal;
  const filters = { q: 'Лада', mechanicId: '4', date: '2027-02-01', status: 'completed' } as const;
  await expect(ordersApi.list('jwt', signal, 0, filters)).rejects.toMatchObject({
    code: 'invalid_pagination',
  });
  await expect(ordersApi.list('jwt', signal, pageSize, filters)).rejects.toMatchObject({
    status: 503,
  });
  expect(Object.fromEntries(new URL(String(fetchMock.mock.calls[1][0])).searchParams)).toEqual({
    limit: String(pageSize),
    offset: String(pageSize),
    ...filters,
  });
});

it('appends a page without duplicating IDs or discarding a refreshed row', () => {
  const updated = { id: 2, status: 'confirmed' };
  const page = appendPage(
    { items: [updated], nextOffset: 25 },
    {
      items: [
        { id: 2, status: 'created' },
        { id: 1, status: 'created' },
      ],
      nextOffset: null,
    },
  );
  expect(page).toEqual({ items: [updated, { id: 1, status: 'created' }], nextOffset: null });
});
