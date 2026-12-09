import { describe, expect, it } from 'vitest';
import { bridgeWith, callRoute } from '../../../../test/route.js';
import { DELETE } from './+server.js';

describe('DELETE /api/sessions/[id]', () => {
  it('deletes the session and answers 204', async () => {
    const deleted: number[] = [];
    const bridge = bridgeWith({
      deleteSession: (id) => {
        deleted.push(id);
        return Promise.resolve();
      },
    });
    const response = await callRoute(DELETE, {
      bridge,
      init: { method: 'DELETE' },
      params: { id: 7 },
    });
    expect(response.status).toBe(204);
    expect(deleted).toEqual([7]);
  });

  it("passes the bridge's refusal on", async () => {
    const refusal = Object.assign(new Error('session 7 is still running'), { status: 409 });
    const bridge = bridgeWith({ deleteSession: () => Promise.reject(refusal) });
    const call = callRoute(DELETE, { bridge, init: { method: 'DELETE' }, params: { id: 7 } });
    await expect(call).rejects.toBe(refusal);
  });
});
