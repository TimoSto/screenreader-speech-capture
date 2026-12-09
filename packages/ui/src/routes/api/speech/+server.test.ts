import { describe, expect, it } from 'vitest';
import type { SessionScope } from '#lib/core/sessions.js';
import type { SpeechPageQuery } from '#lib/server/bridge-api.js';
import { bridgeWith, callRoute } from '../../../test/route.js';
import { DELETE, GET } from './+server.js';

const PAGE = { entries: [], truncated: false, hasMore: false };

describe('GET /api/speech', () => {
  it("reads the scope's page, passing since and limit on as they are", async () => {
    const reads: [SessionScope | null, SpeechPageQuery][] = [];
    const bridge = bridgeWith({
      speech: (scope, page) => {
        reads.push([scope, page]);
        return Promise.resolve(PAGE);
      },
    });
    const response = await callRoute(GET, { bridge, url: '/ui/api/speech?session=3&since=x' });
    expect(await response.json()).toEqual(PAGE);
    await callRoute(GET, { bridge, url: '/ui/api/speech?session=none&since=5&limit=50' });
    await callRoute(GET, { bridge, url: '/ui/api/speech' });
    expect(reads).toEqual([
      [3, { since: 'x', limit: null }],
      ['none', { since: '5', limit: '50' }],
      [null, { since: null, limit: null }],
    ]);
  });

  it('answers 400 for a session that is neither an id nor none', async () => {
    const call = callRoute(GET, { bridge: bridgeWith({}), url: '/ui/api/speech?session=all' });
    await expect(call).rejects.toMatchObject({ status: 400 });
  });
});

describe('DELETE /api/speech', () => {
  it('clears the scope, or everything without one, and answers 204', async () => {
    const cleared: (SessionScope | null)[] = [];
    const bridge = bridgeWith({
      clearSpeech: (scope) => {
        cleared.push(scope);
        return Promise.resolve();
      },
    });
    const init = { method: 'DELETE' };
    expect(
      (await callRoute(DELETE, { bridge, init, url: '/ui/api/speech?session=2' })).status,
    ).toBe(204);
    await callRoute(DELETE, { bridge, init, url: '/ui/api/speech' });
    expect(cleared).toEqual([2, null]);
  });
});
