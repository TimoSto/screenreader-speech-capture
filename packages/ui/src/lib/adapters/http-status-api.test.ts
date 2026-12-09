import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, recordFetch } from '../../test/fetch.js';
import { statusWith } from '../../test/status.js';
import { HttpStatusApi } from './http-status-api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HttpStatusApi', () => {
  it('reads the status from the route', async () => {
    const status = statusWith();
    const calls = recordFetch(() => jsonResponse(status));
    await expect(new HttpStatusApi('/ui/api/status').fetch()).resolves.toEqual(status);
    expect(calls).toMatchObject([{ url: '/ui/api/status', method: 'GET' }]);
  });

  it("rejects with the route's message", async () => {
    recordFetch(() => jsonResponse({ message: 'The bridge is not reachable' }, 502));
    await expect(new HttpStatusApi('/ui/api/status').fetch()).rejects.toThrow(
      'The bridge is not reachable',
    );
  });
});
