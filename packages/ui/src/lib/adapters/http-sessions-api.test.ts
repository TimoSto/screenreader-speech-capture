import { afterEach, describe, expect, it, vi } from 'vitest';
import { jsonResponse, recordFetch } from '../../test/fetch.js';
import { sessionWith } from '../../test/session.js';
import { HttpSessionsApi } from './http-sessions-api.js';

// The remote query needs SvelteKit's runtime; here it is a query whose `refresh` reads the next
// answer of `listed`.
const remote = vi.hoisted(() => ({ listed: [] as unknown[], refreshes: 0 }));
vi.mock('#lib/remote/sessions.remote.js', () => {
  const query = {
    current: undefined as unknown,
    refresh() {
      remote.refreshes += 1;
      query.current = remote.listed.shift();
      return Promise.resolve();
    },
  };
  return { getSessions: () => query };
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const api = new HttpSessionsApi('/ui/api/sessions');

describe('HttpSessionsApi', () => {
  it('asks the server again on every list', async () => {
    const first = { sessions: [], currentId: null, outsideEntries: 0 };
    const second = { sessions: [sessionWith({ id: 1 })], currentId: 1, outsideEntries: 2 };
    remote.listed.push(first, second);
    await expect(api.list()).resolves.toEqual(first);
    await expect(api.list()).resolves.toEqual(second);
    expect(remote.refreshes).toBe(2);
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
