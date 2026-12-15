import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, recordFetch } from '../../test/fetch.js';
import { sessionWith } from '../../test/session.js';
import { HttpSessionsApi } from './http-sessions-api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const api = new HttpSessionsApi('/ui/api/sessions');

describe('HttpSessionsApi', () => {
  it('reads the list', async () => {
    const list = { sessions: [sessionWith({ id: 1 })], currentId: 1, outsideEntries: 2, now: 5 };
    const calls = recordFetch(() => jsonResponse(list));
    await expect(api.list()).resolves.toEqual(list);
    expect(calls).toMatchObject([{ url: '/ui/api/sessions', method: 'GET' }]);
  });

  it('starts a session with POST and answers the started one', async () => {
    const started = { ...sessionWith({ id: 2, name: 'checkout' }), replaced: null };
    const calls = recordFetch(() => jsonResponse(started, 201));
    await expect(api.start('checkout', 'nightly-42')).resolves.toEqual(started);
    expect(calls).toMatchObject([
      { url: '/ui/api/sessions', method: 'POST', body: { name: 'checkout', run: 'nightly-42' } },
    ]);
  });

  it('ends and deletes a session by id', async () => {
    const calls = recordFetch();
    await api.end(3);
    await api.delete(4);
    expect(calls.map(({ method, url }) => `${method} ${url}`)).toEqual([
      'POST /ui/api/sessions/3/end',
      'DELETE /ui/api/sessions/4',
    ]);
  });

  it("rejects with the route's message", async () => {
    recordFetch(() => jsonResponse({ message: 'session 4 is still running' }, 409));
    await expect(api.delete(4)).rejects.toThrow('session 4 is still running');
  });
});
