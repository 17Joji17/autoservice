import { afterEach, describe, expect, it, vi } from 'vitest';

import { authApi } from './auth';
import type { User } from './auth';
import { ApiError } from './client';

const user: User = {
  id: 12,
  name: 'Иван Петров',
  email: 'ivan@example.com',
  phone: '+79991234567',
  role: 'client',
};

afterEach(() => vi.unstubAllGlobals());

describe('authApi', () => {
  it('sends registration and login as public JSON requests', async () => {
    const session = { accessToken: 'jwt', tokenType: 'Bearer', user };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(user, { status: 201 }))
      .mockResolvedValueOnce(Response.json(session));
    vi.stubGlobal('fetch', fetchMock);

    const credentials = { email: user.email, password: 'password123' };
    const registration = { ...credentials, name: user.name, phone: user.phone };
    await expect(authApi.register(registration)).resolves.toEqual(user);
    await expect(authApi.login(credentials)).resolves.toEqual(session);

    for (const [index, path, body] of [
      [0, '/auth/register', registration],
      [1, '/auth/login', credentials],
    ] as const) {
      const [url, options] = fetchMock.mock.calls[index];
      expect(url).toEqual(expect.stringContaining(path));
      expect(options?.method).toBe('POST');
      expect(options?.body).toBe(JSON.stringify(body));
      const headers = new Headers(options?.headers);
      expect(headers.get('Content-Type')).toBe('application/json');
      expect(headers.has('Authorization')).toBe(false);
    }
  });

  it('uses the Bearer token and sends all three profile fields', async () => {
    const profile = { name: 'Новое имя', email: user.email, phone: user.phone };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(user))
      .mockResolvedValueOnce(Response.json({ ...user, ...profile }));
    vi.stubGlobal('fetch', fetchMock);

    const signal = new AbortController().signal;
    await expect(authApi.getProfile('jwt', signal)).resolves.toEqual(user);
    await expect(authApi.updateProfile('jwt', profile)).resolves.toEqual({ ...user, ...profile });

    const [[getUrl, getOptions], [patchUrl, patchOptions]] = fetchMock.mock.calls;
    expect(getUrl).toEqual(expect.stringContaining('/me'));
    expect(patchUrl).toBe(getUrl);
    expect(getOptions).toMatchObject({ method: 'GET', signal });
    expect(patchOptions).toMatchObject({ method: 'PATCH', body: JSON.stringify(profile) });
    for (const options of [getOptions, patchOptions]) {
      expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer jwt');
    }
  });

  it('preserves the status and API code of a rejected session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: { code: 'unauthorized', message: 'Invalid or expired token' },
          },
          { status: 401 },
        ),
      ),
    );

    await expect(authApi.getProfile('expired', new AbortController().signal)).rejects.toEqual(
      new ApiError(401, 'unauthorized', 'Invalid or expired token'),
    );
  });
});
