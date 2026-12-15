/* eslint-disable @typescript-eslint/unbound-method -- `vi.fn` spies on the fake API are asserted on directly */
import { describe, expect, it, vi } from 'vitest';
import type { ConfigPatchDto } from '@screenreader-speech-capture/shared';
import { SettingRejected, type ConfigApi, type ConfigState } from '#lib/core/config.js';
import { createConfigStore } from './config.svelte.js';
import { configWith } from '../../test/config.js';

const config = configWith({ http: { host: '127.0.0.1' } });

function fakeApi(overrides: Record<string, string> = {}) {
  const state: ConfigState = { active: config, saved: config, overrides };
  const api: ConfigApi = {
    fetch: vi.fn(() => Promise.resolve({ ...state })),
    update: vi.fn((patch: ConfigPatchDto) => {
      if (patch.tcp?.port === 80) {
        return Promise.reject(new SettingRejected('tcp.port: in use', 'tcp.port'));
      }
      state.saved = { ...state.saved, tcp: { ...state.saved.tcp, ...patch.tcp } };
      return Promise.resolve(state.saved);
    }),
  };
  return api;
}

describe('createConfigStore', () => {
  it('has nothing before the first read', () => {
    const store = createConfigStore(fakeApi());
    expect(store.saved).toBeNull();
    expect(store.active).toBeNull();
  });

  it('says that a read is under way until it succeeds or fails', async () => {
    const api = fakeApi();
    const store = createConfigStore(api);
    expect(store.reading).toBe(false);
    const succeeding = store.refresh();
    expect(store.reading).toBe(true);
    await succeeding;
    expect(store.reading).toBe(false);

    vi.mocked(api.fetch).mockRejectedValueOnce(new Error('gone'));
    const failing = store.refresh();
    expect(store.reading).toBe(true);
    await failing;
    expect(store.reading).toBe(false);
  });

  it('shows the seeded configuration without a request, and the newest seed wins', () => {
    const api = fakeApi();
    const store = createConfigStore(api);
    store.seed({ active: config, saved: config, overrides: {} });
    expect(store.active?.tcp.port).toBe(4449);
    const saved = { ...config, tcp: { ...config.tcp, port: 4450 } };
    store.seed({ active: config, saved, overrides: {} });
    store.seed(null);
    expect(store.saved?.tcp.port).toBe(4450);
    expect(api.fetch).not.toHaveBeenCalled();
  });

  it('reads the active and the saved configuration and the overrides', async () => {
    const store = createConfigStore(fakeApi({ 'tcp.port': '--tcp-port' }));
    await store.refresh();
    expect(store.saved).not.toBeNull();
    expect(store.active?.tcp.port).toBe(4449);
    expect(store.overrides).toEqual({ 'tcp.port': '--tcp-port' });
  });

  it('keeps the saved setting apart from the one in use until the bridge restarts', async () => {
    const api = fakeApi();
    const store = createConfigStore(api);
    await store.refresh();
    await store.save({ tcp: { port: 4450 } });
    expect(api.update).toHaveBeenCalledWith({ tcp: { port: 4450 } });
    expect(store.active?.tcp.port).toBe(4449);
    expect(store.saved?.tcp.port).toBe(4450);
  });

  it('shows what was saved even when the read after it fails', async () => {
    const api = fakeApi();
    const store = createConfigStore(api);
    await store.refresh();
    vi.mocked(api.fetch).mockRejectedValueOnce(new Error('down'));
    await store.save({ tcp: { port: 4450 } });
    expect(store.saved?.tcp.port).toBe(4450);
    expect(store.active?.tcp.port).toBe(4449);
    expect(store.reachable).toBe(false);
  });

  it('rejects with the bridge message and keeps what it knew', async () => {
    const store = createConfigStore(fakeApi());
    await store.refresh();
    await expect(store.save({ tcp: { port: 80 } })).rejects.toMatchObject({
      message: 'tcp.port: in use',
      field: 'tcp.port',
    });
    expect(store.saved?.tcp.port).toBe(4449);
  });

  it('keeps the last configuration and says so when the bridge is unreachable', async () => {
    const api = fakeApi();
    const store = createConfigStore(api);
    await store.refresh();
    vi.mocked(api.fetch).mockRejectedValueOnce(new Error('down'));
    await store.refresh();
    expect(store.reachable).toBe(false);
    expect(store.active?.tcp.port).toBe(4449);
    await store.refresh();
    expect(store.reachable).toBe(true);
  });
});
