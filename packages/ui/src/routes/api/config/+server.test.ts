import { describe, expect, it } from 'vitest';
import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
import { configWith } from '../../../test/config.js';
import { bridgeWith, callRoute, refusalOf } from '../../../test/route.js';
import { GET, PUT } from './+server.js';

describe('GET /api/config', () => {
  it('answers the active and saved config and the overrides in one go', async () => {
    const active = configWith();
    const saved = configWith({ tcp: { port: 4450 } });
    const bridge = bridgeWith({
      config: (view) => Promise.resolve(view === 'active' ? active : saved),
      configOverrides: () => Promise.resolve({ overrides: { 'http.port': '--http-port' } }),
    });
    const response = await callRoute(GET, { bridge });
    expect(await response.json()).toEqual({
      active,
      saved,
      overrides: { 'http.port': '--http-port' },
    });
  });
});

describe('PUT /api/config', () => {
  it('saves a valid patch and answers with the saved config', async () => {
    const patches: ConfigPatchDto[] = [];
    const saved = configWith({ buffer: { maxEntries: 500 } });
    const bridge = bridgeWith({
      updateConfig: (patch) => {
        patches.push(patch);
        return Promise.resolve(saved);
      },
    });
    const response = await callRoute(PUT, {
      bridge,
      init: { method: 'PUT', body: { buffer: { maxEntries: 500 } } },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(saved);
    expect(patches).toEqual([{ buffer: { maxEntries: 500 } }]);
  });

  it('answers 400 naming the setting, without asking the bridge', async () => {
    const refusal = await refusalOf(
      callRoute(PUT, {
        bridge: bridgeWith({}),
        init: { method: 'PUT', body: { tcp: { port: 'x' } } },
      }),
    );
    expect(refusal.status).toBe(400);
    expect(refusal.body.message).toMatch(/^Invalid setting at tcp\.port: /);
    expect(refusal.body.field).toBe('tcp.port');
  });

  it('answers 400 for a body that is not JSON', async () => {
    const call = callRoute(PUT, { bridge: bridgeWith({}), init: { method: 'PUT', body: '{' } });
    await expect(call).rejects.toMatchObject({ status: 400 });
  });

  it("passes the bridge's refusal on", async () => {
    const refusal = Object.assign(new Error('port in use'), { status: 409 });
    const bridge = bridgeWith({ updateConfig: () => Promise.reject(refusal) });
    const call = callRoute(PUT, { bridge, init: { method: 'PUT', body: { tcp: { port: 1 } } } });
    await expect(call).rejects.toBe(refusal);
  });
});
