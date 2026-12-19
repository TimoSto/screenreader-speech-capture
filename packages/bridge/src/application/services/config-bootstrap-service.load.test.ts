import { describe, expect, it } from 'vitest';
import { MemoryConfigStore } from '../../../test/fakes.js';
import { ConfigStoreError, type ConfigStore } from '../ports/out/config-store.js';
import { DEFAULT_CONFIG, type ConfigField } from '../../domain/config/index.js';
import { ConfigError } from '../ports/in/prepare-config.js';
import { ConfigBootstrapService } from './config-bootstrap-service.js';

const sources = new Map<ConfigField, string>([['http.port', '--http-port']]);

/** `load` needs only the store. */
const loadConfig = (
  store: ConfigStore,
  overrides: unknown,
  named?: ReadonlyMap<ConfigField, string>,
) =>
  new ConfigBootstrapService({
    store,
    hostCheck: { cannotListen: () => Promise.resolve(undefined) },
    howToFixHost: () => '',
  }).load(overrides, named);

describe('ConfigBootstrapService.load', () => {
  it('applies defaults, then the file, then the overrides', async () => {
    const store = new MemoryConfigStore({ tcp: { port: 1 }, http: { port: 2 } });
    const { config, file, pinned } = await loadConfig(store, { http: { port: 3 } }, sources);
    expect(config.tcp.port).toBe(1);
    expect(config.http.port).toBe(3);
    expect(config.buffer).toEqual(DEFAULT_CONFIG.buffer);
    expect(file).toEqual({ tcp: { port: 1 }, http: { port: 2 } });
    expect([...pinned]).toEqual([['http.port', '--http-port']]);
  });

  it('works without a config file', async () => {
    const { config } = await loadConfig(new MemoryConfigStore(), {}, sources);
    expect(config).toEqual(DEFAULT_CONFIG);
  });

  it('returns what the store warns about', async () => {
    const store: ConfigStore = {
      location: 'x',
      load: (onWarning) => {
        onWarning?.('using the backup');
        return Promise.resolve({});
      },
      save: () => Promise.resolve(),
    };
    expect((await loadConfig(store, {}, sources)).warnings).toEqual(['using the backup']);
  });

  it('leaves unknown settings of the file out and warns', async () => {
    const store = new MemoryConfigStore({ tcp: { port: 1, keepAlive: true }, auth: {} });
    const { config, file, warnings } = await loadConfig(store, {}, sources);
    expect(config).toEqual({ ...DEFAULT_CONFIG, tcp: { ...DEFAULT_CONFIG.tcp, port: 1 } });
    expect(file).toEqual({ tcp: { port: 1 } });
    expect(warnings).toEqual([
      'tcp.keepAlive: unknown setting in memory:config.json, ignored',
      'auth: unknown setting in memory:config.json, ignored',
    ]);
  });

  // Releases before #589 took `[]` for an empty section, so narrowing that would stop a start
  // (docs/implementation/decisions.md#the-config-file-tolerates-unknown-settings).
  it('starts with a file whose section is an empty list', async () => {
    const store = new MemoryConfigStore({ tcp: [], http: { port: 2 } });
    const { config, file, warnings } = await loadConfig(store, {}, sources);
    expect(config.http.port).toBe(2);
    expect(config.tcp).toEqual(DEFAULT_CONFIG.tcp);
    expect(file).toEqual({ http: { port: 2 } });
    expect(warnings).toEqual([]);
  });

  it('refuses unknown settings from flags and variables', async () => {
    const load = loadConfig(new MemoryConfigStore(), { tcp: { keepAlive: true } }, sources);
    await expect(load).rejects.toThrow(ConfigError);
  });

  it('warns about a setting of the file that a flag or variable overrides', async () => {
    const store = new MemoryConfigStore({ tcp: { port: 1 }, http: { port: 2 } });
    const { warnings } = await loadConfig(store, { tcp: { port: 3 }, http: { port: 4 } }, sources);
    expect(warnings).toEqual([
      'tcp.port: the config file sets 1, but a flag or environment variable sets 3, which wins',
      'http.port: the config file sets 2, but --http-port sets 4, which wins',
    ]);
  });

  it('refuses two settings on the same port', async () => {
    const load = loadConfig(new MemoryConfigStore({ tcp: { port: 7 } }), { http: { port: 7 } });
    await expect(load).rejects.toThrow(/^Invalid setting: /);
  });

  it('names the config file for an invalid setting in it', async () => {
    const store = new MemoryConfigStore({ tcp: { port: -1 } });
    const error = await loadConfig(store, {}, sources).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toBe(
      'Invalid setting in the config file memory:config.json: tcp.port: must be a whole number from 0 to 65535',
    );
  });

  it('names the flag for an invalid override', async () => {
    const error = await loadConfig(
      new MemoryConfigStore(),
      { http: { port: 70000 } },
      sources,
    ).catch((e: unknown) => e);
    expect((error as Error).message).toMatch(/^Invalid --http-port: http\.port: /);
  });

  it('wraps a store that cannot be read', async () => {
    const store: ConfigStore = {
      location: 'x',
      load: () => Promise.reject(new ConfigStoreError('not JSON')),
      save: () => Promise.resolve(),
    };
    const error = await loadConfig(store, {}, sources).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConfigError);
    expect((error as Error).message).toBe('not JSON');
  });

  it('passes on a failure of the store that is not about the file', async () => {
    const bug = new TypeError('a bug');
    const store: ConfigStore = {
      location: 'x',
      load: () => Promise.reject(bug),
      save: () => Promise.resolve(),
    };
    await expect(loadConfig(store, {}, sources)).rejects.toBe(bug);
  });
});
