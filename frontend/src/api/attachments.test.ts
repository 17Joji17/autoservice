import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachmentsApi } from './attachments';
import { ApiError } from './client';

afterEach(() => vi.unstubAllGlobals());

describe('order attachment requests', () => {
  it('sends multipart data with the file field and leaves the boundary to fetch', async () => {
    const metadata = {
      id: 4,
      name: 'осмотр.pdf',
      size: 7,
      mimeType: 'application/pdf',
      uploadedAt: '2027-01-15T10:00:00Z',
    };
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json(metadata, { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const file = new File(['%PDF-1.4'], metadata.name, { type: metadata.mimeType });

    await expect(attachmentsApi.upload('token', 2, file)).resolves.toEqual(metadata);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toEqual(expect.stringMatching(/\/orders\/2\/attachments$/));
    expect(options?.method).toBe('POST');
    expect((options?.body as FormData).get('file')).toBe(file);
    const headers = new Headers(options?.headers);
    expect(headers.get('Authorization')).toBe('Bearer token');
    expect(headers.has('Content-Type')).toBe(false);
  });

  it('reads downloads as Blob and handles a bodyless delete', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response('%PDF-1.4', { headers: { 'Content-Type': 'application/pdf' } }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const blob = await attachmentsApi.download('token', 2, 4);
    expect(blob.type).toBe('application/pdf');
    expect(await blob.text()).toBe('%PDF-1.4');
    await expect(attachmentsApi.remove('token', 2, 4)).resolves.toBeUndefined();
    for (const [url, options] of fetchMock.mock.calls) {
      expect(url).toEqual(expect.stringMatching(/\/orders\/2\/attachments\/4$/));
      expect(new Headers(options?.headers).get('Authorization')).toBe('Bearer token');
    }
    expect(fetchMock.mock.calls[1][1]?.method).toBe('DELETE');
  });

  it('preserves JSON error codes for binary downloads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        Response.json(
          {
            error: { code: 'storage_unavailable', message: 'File unavailable' },
          },
          { status: 503 },
        ),
      ),
    );
    await expect(attachmentsApi.download('token', 2, 4)).rejects.toEqual(
      new ApiError(503, 'storage_unavailable', 'File unavailable'),
    );
  });
});
