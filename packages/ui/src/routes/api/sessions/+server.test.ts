import { describe, expect, it } from 'vitest';
import type { StartSessionRequestDto } from '@screenreader-speech-capture/shared';
import { sessionWith } from '../../../test/session.js';
import { bridgeWith, callRoute, refusalOf } from '../../../test/route.js';
import { GET, POST } from './+server.js';

describe('GET /api/sessions', () => {
  it("answers the bridge's list with the time it was read", async () => {
    const list = { sessions: [sessionWith({ id: 3 })], currentId: 3, outsideEntries: 1 };
    const response = await callRoute(GET, {
      bridge: bridgeWith({ sessions: () => Promise.resolve(list) }),
    });
    expect(await response.json()).toEqual({ ...list, now: expect.any(Number) as number });
  });
});

describe('POST /api/sessions', () => {
  it('starts the session, without replacing one, and answers 201 with it', async () => {
    const started = { ...sessionWith({ id: 3, name: 'checkout' }), replaced: null };
    const requests: StartSessionRequestDto[] = [];
    const bridge = bridgeWith({
      startSession: (request) => {
        requests.push(request);
        return Promise.resolve(started);
      },
    });
    const response = await callRoute(POST, {
      bridge,
      init: { method: 'POST', body: { name: 'checkout', run: 'nightly-42' } },
    });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual(started);
    expect(requests).toEqual([{ name: 'checkout', run: 'nightly-42', replace: false }]);
  });

  it('answers 400 for a missing name or a body that is not JSON', async () => {
    for (const body of [{ run: 'x' }, { name: 'a', other: 1 }, '{']) {
      const refusal = await refusalOf(
        callRoute(POST, { bridge: bridgeWith({}), init: { method: 'POST', body } }),
      );
      expect(refusal.status, JSON.stringify(body)).toBe(400);
      expect(refusal.body.message).toMatch(/^Invalid session/);
    }
  });
});
