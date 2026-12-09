import { describe, expect, it } from 'vitest';
import { bridgeWith, callRoute } from '../../../../../test/route.js';
import { POST } from './+server.js';

describe('POST /api/sessions/[id]/end', () => {
  it('ends the session and answers 204', async () => {
    const ended: number[] = [];
    const bridge = bridgeWith({
      endSession: (id) => {
        ended.push(id);
        return Promise.resolve();
      },
    });
    const response = await callRoute(POST, { bridge, init: { method: 'POST' }, params: { id: 4 } });
    expect(response.status).toBe(204);
    expect(ended).toEqual([4]);
  });
});
