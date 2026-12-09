import { describe, expect, it } from 'vitest';
import type { StartSessionRequestDto } from '@screenreader-speech-capture/shared';
import { sessionWith } from '../../../test/session.js';
import { bridgeWith, callRoute, refusalOf } from '../../../test/route.js';
import { POST } from './+server.js';

describe('POST /api/sessions', () => {
  it('starts the session and answers 201 with it', async () => {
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
    expect(requests).toEqual([{ name: 'checkout', run: 'nightly-42' }]);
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
