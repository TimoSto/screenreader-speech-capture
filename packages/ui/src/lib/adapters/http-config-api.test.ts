import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingRejected } from '#lib/core/config.js';
import { configWith } from '../../test/config.js';
import { jsonResponse, recordFetch } from '../../test/fetch.js';
import { HttpConfigApi } from './http-config-api.js';

afterEach(() => {
  vi.unstubAllGlobals();
});

const api = new HttpConfigApi('/ui/api/config');

describe('HttpConfigApi', () => {
  it('reads the config state from the route', async () => {
    const state = { active: configWith(), saved: configWith(), overrides: {} };
    const calls = recordFetch(() => jsonResponse(state));
    await expect(api.fetch()).resolves.toEqual(state);
    expect(calls).toMatchObject([{ url: '/ui/api/config', method: 'GET' }]);
  });

  it('saves a patch with PUT and answers the saved config', async () => {
    const saved = configWith({ tcp: { port: 4450 } });
    const calls = recordFetch(() => jsonResponse(saved));
    await expect(api.update({ tcp: { port: 4450 } })).resolves.toEqual(saved);
    expect(calls).toMatchObject([
      { url: '/ui/api/config', method: 'PUT', body: { tcp: { port: 4450 } } },
    ]);
  });

  it('rejects a refused save with the setting the route names', async () => {
    recordFetch(() => jsonResponse({ message: 'port in use', field: 'tcp.port' }, 400));
    const rejected = await api.update({ tcp: { port: 1 } }).catch((error: unknown) => error);
    expect(rejected).toBeInstanceOf(SettingRejected);
    expect(rejected).toMatchObject({ message: 'port in use', field: 'tcp.port' });
  });

  it('rejects with the status when the answer is no error body', async () => {
    recordFetch(() => new Response('<html>', { status: 502 }));
    const rejected = await api.fetch().catch((error: unknown) => error);
    expect(rejected).not.toBeInstanceOf(SettingRejected);
    expect(rejected).toMatchObject({ message: 'The request answered 502' });
  });
});
