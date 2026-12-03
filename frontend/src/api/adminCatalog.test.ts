import { afterEach, expect, it, vi } from 'vitest';
import { adminCatalogApi, serviceCategoriesApi } from './adminCatalog';

afterEach(() => vi.unstubAllGlobals());

it('lists categories publicly and creates and edits them with JWT', async () => {
  const values = { name: 'Диагностика', description: 'Проверка автомобиля' };
  const category = { id: 7, ...values };
  const fetchMock = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json([category]))
    .mockResolvedValueOnce(Response.json(category, { status: 201 }))
    .mockResolvedValueOnce(Response.json(category));
  vi.stubGlobal('fetch', fetchMock);

  const signal = new AbortController().signal;
  await expect(serviceCategoriesApi.list(signal)).resolves.toEqual([category]);
  await expect(serviceCategoriesApi.create('jwt', values)).resolves.toEqual(category);
  await expect(serviceCategoriesApi.update('jwt', category.id, values)).resolves.toEqual(category);

  const [[listUrl, listOptions], [createUrl, createOptions], [editUrl, editOptions]] =
    fetchMock.mock.calls;
  expect(new URL(String(listUrl)).pathname).toBe('/api/v1/service-categories');
  expect(listOptions?.signal).toBe(signal);
  expect(new Headers(listOptions?.headers).get('Authorization')).toBeNull();
  expect(new URL(String(createUrl)).pathname).toBe('/api/v1/service-categories');
  expect(new URL(String(editUrl)).pathname).toBe('/api/v1/service-categories/7');
  expect(createOptions).toMatchObject({ method: 'POST', body: JSON.stringify(values) });
  expect(editOptions).toMatchObject({ method: 'PATCH', body: JSON.stringify(values) });
  for (const options of [createOptions, editOptions]) {
    expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer jwt');
  }
});

it('preserves the distinction between omitted, assigned and cleared category fields', async () => {
  const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ id: 1 }));
  vi.stubGlobal('fetch', fetchMock);
  const fields = {
    name: 'Осмотр',
    description: '',
    price: 250,
    durationMinutes: 30,
    isAvailable: true,
  };
  await adminCatalogApi.create('jwt', fields);
  await adminCatalogApi.update('jwt', 1, { ...fields, categoryId: 7 });
  await adminCatalogApi.update('jwt', 1, { ...fields, categoryId: null });
  await adminCatalogApi.update('jwt', 1, { ...fields, isAvailable: false });
  expect(fetchMock.mock.calls.map(([, options]) => JSON.parse(String(options?.body)))).toEqual([
    fields,
    { ...fields, categoryId: 7 },
    { ...fields, categoryId: null },
    { ...fields, isAvailable: false },
  ]);
});
