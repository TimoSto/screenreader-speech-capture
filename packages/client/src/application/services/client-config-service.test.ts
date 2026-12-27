import { describe, expect, it } from 'vitest';
import type { StoredSettings } from '../../domain/client-config.js';
import { ClientConfigError } from '../../domain/errors.js';
import type { ClientConfigPatch, ClientConfigStore } from '../ports/out/client-config-store.js';
import { ClientConfigService } from './client-config-service.js';

class MemoryStore implements ClientConfigStore {
  readonly location = 'memory';
  reads = 0;
  constructor(public data: StoredSettings = {}) {}
  load(): Promise<StoredSettings> {
    this.reads += 1;
    return Promise.resolve({ ...this.data });
  }
  save(patch: ClientConfigPatch): Promise<void> {
    const next: Record<string, unknown> = { ...this.data };
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) delete next[key];
      else next[key] = value;
    }
    this.data = next;
    return Promise.resolve();
  }
}

describe('ClientConfigService', () => {
  describe('get', () => {
    it('prefers the explicit value, then SR_SPEECH_URL, without reading the store', async () => {
      const store = new MemoryStore({ url: 'http://stored:1' });
      const service = new ClientConfigService({ store, env: { url: 'http://env:1' } });
      expect(await service.get('url', { url: 'http://explicit:1/' })).toEqual({
        key: 'url',
        value: 'http://explicit:1',
        source: 'explicit',
      });
      expect(await service.get('url')).toEqual({
        key: 'url',
        value: 'http://env:1',
        source: 'env',
      });
      expect(store.reads).toBe(0);
    });

    it('then the stored value, then the default', async () => {
      const store = new MemoryStore({ url: 'http://stored:1' });
      const service = new ClientConfigService({ store });
      expect((await service.get('url')).source).toBe('config');
      store.data = {};
      expect(await service.get('url')).toEqual({
        key: 'url',
        value: 'http://localhost:5151',
        source: 'default',
      });
    });

    it('passes store errors on', async () => {
      const store = new MemoryStore();
      store.load = () => Promise.reject(new ClientConfigError('broken'));
      await expect(new ClientConfigService({ store }).get('url')).rejects.toThrow('broken');
    });
  });

  describe('an invalid stored value', () => {
    it('only fails the setting it belongs to', async () => {
      const badOutput = new ClientConfigService({
        store: new MemoryStore({ url: 'http://vm:1', output: 'yaml' }),
      });
      expect((await badOutput.get('url')).value).toBe('http://vm:1');
      await expect(badOutput.get('output')).rejects.toThrow(
        new ClientConfigError('"output" in memory "yaml" must be text or json'),
      );
      const badUrl = new ClientConfigService({
        store: new MemoryStore({ url: 'nope', output: 'json' }),
      });
      expect((await badUrl.get('output')).value).toBe('json');
      await expect(badUrl.get('url')).rejects.toThrow(ClientConfigError);
      expect((await badUrl.get('url', { url: 'http://x:1' })).value).toBe('http://x:1');
    });

    it('is an error when empty, not the default', async () => {
      const service = new ClientConfigService({ store: new MemoryStore({ url: '' }) });
      await expect(service.get('url')).rejects.toThrow(ClientConfigError);
    });

    it('is named by list, together with every other one in use', async () => {
      const store = new MemoryStore({ url: 'nope', output: 'yaml' });
      const service = new ClientConfigService({ store });
      const url = '"url" in memory "nope" is not a valid URL (e.g. http://my-vm:5151)';
      const output = '"output" in memory "yaml" must be text or json';
      await expect(service.list()).rejects.toThrow(new ClientConfigError(`${url}\n${output}`));
      expect(store.reads).toBe(1);
      await expect(service.list({ url: 'http://x:1' })).rejects.toThrow(
        new ClientConfigError(output),
      );
    });

    it('is not read by list when every setting is overridden', async () => {
      const store = new MemoryStore({ url: 'nope', output: 'yaml' });
      const service = new ClientConfigService({ store, env: { output: 'json' } });
      expect(await service.list({ url: 'http://x:1' })).toHaveLength(2);
      expect(store.reads).toBe(0);
    });
  });

  it('set normalises, saves and reports when SR_SPEECH_URL hides the value', async () => {
    const store = new MemoryStore();
    expect(await new ClientConfigService({ store }).set('url', 'http://vm:1/')).toEqual({
      key: 'url',
      value: 'http://vm:1',
    });
    expect(store.data).toEqual({ url: 'http://vm:1' });
    expect(
      await new ClientConfigService({ store, env: { url: 'http://env:1' } }).set(
        'url',
        'http://vm:2',
      ),
    ).toMatchObject({ shadowedBy: 'env' });
  });

  it('resolves the output format like the URL, each key with its own env variable', async () => {
    const store = new MemoryStore({ url: 'http://stored:1', output: 'json' });
    const service = new ClientConfigService({ store, env: { url: 'http://env:1' } });
    expect(await service.get('output')).toEqual({ key: 'output', value: 'json', source: 'config' });
    expect(await service.get('output', { output: 'text' })).toMatchObject({ source: 'explicit' });
    const env = new ClientConfigService({ store, env: { output: 'TEXT' } });
    expect(await env.get('output')).toEqual({ key: 'output', value: 'text', source: 'env' });
    expect(await env.set('output', 'json')).toEqual({
      key: 'output',
      value: 'json',
      shadowedBy: 'env',
    });
    expect(store.data).toEqual({ url: 'http://stored:1', output: 'json' });
    await expect(service.set('output', 'xml')).rejects.toThrow(ClientConfigError);
    store.data = {};
    expect(await service.get('output')).toMatchObject({ value: 'text', source: 'default' });
  });

  it('set rejects an invalid value without saving', async () => {
    const store = new MemoryStore({ url: 'http://vm:1' });
    await expect(new ClientConfigService({ store }).set('url', 'vm:1')).rejects.toThrow(
      ClientConfigError,
    );
    expect(store.data).toEqual({ url: 'http://vm:1' });
  });

  it('unset removes the value', async () => {
    const store = new MemoryStore({ url: 'http://vm:1' });
    expect(await new ClientConfigService({ store }).unset('url')).toEqual({ key: 'url' });
    expect(store.data).toEqual({});
  });

  it('list returns every key', async () => {
    const service = new ClientConfigService({ store: new MemoryStore() });
    expect(await service.list({ url: 'http://x:1' })).toEqual([
      { key: 'url', value: 'http://x:1', source: 'explicit' },
      { key: 'output', value: 'text', source: 'default' },
    ]);
  });

  it.each(['get', 'set', 'unset'] as const)('%s rejects an unknown key', async (method) => {
    const service = new ClientConfigService({ store: new MemoryStore() });
    await expect(service[method]('colour', 'red')).rejects.toThrow(/Unknown config key "colour"/);
  });

  it('location is the store location', () => {
    expect(new ClientConfigService({ store: new MemoryStore() }).location).toBe('memory');
  });
});
