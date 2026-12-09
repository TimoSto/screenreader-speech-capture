import { describe, expect, it } from 'vitest';
import { statusWith } from '../../../test/status.js';
import { bridgeWith, callRoute } from '../../../test/route.js';
import { GET } from './+server.js';

describe('GET /api/status', () => {
  it("answers the bridge's status", async () => {
    const status = statusWith();
    const response = await callRoute(GET, {
      bridge: bridgeWith({ status: () => Promise.resolve(status) }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(status);
  });

  it("passes the bridge's failure on", async () => {
    const failure = Object.assign(new Error('bridge unreachable'), { status: 502 });
    const call = callRoute(GET, { bridge: bridgeWith({ status: () => Promise.reject(failure) }) });
    await expect(call).rejects.toBe(failure);
  });
});
