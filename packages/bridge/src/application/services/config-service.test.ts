import { describe, expect, it } from 'vitest';
import { FakeHostCheck, MemoryConfigStore, MemoryLogger } from '../../../test/fakes.js';
import {
  DEFAULT_CONFIG,
  mergeConfig,
  startConfig,
  validatePatch,
  type ConfigField,
  type ConfigPatch,
} from '../../domain/config/index.js';
import { AppError } from '../../domain/errors.js';
import type { HostCheck } from '../ports/out/host-check.js';
import { ConfigService } from './config-service.js';

const loadedDefaults = {
  config: DEFAULT_CONFIG,
  overrides: validatePatch({}),
  pinned: new Map<ConfigField, string>(),
};

function setup(
  options: {
    file?: ConfigPatch;
    overrides?: ConfigPatch;
    /** Settings replaced for this run only (a saved host that can't be bound). */
    replaced?: ConfigPatch;
    pinned?: ConfigField[];
    hostCheck?: HostCheck;
  } = {},
) {
  const file = options.file ?? {};
  const store = new MemoryConfigStore(file);
  const logger = new MemoryLogger();
  const overrides = validatePatch(options.overrides ?? {});
  const loaded = startConfig(validatePatch(file), overrides);
  const pinned = new Map((options.pinned ?? []).map((field) => [field, `--${field}`]));
  const config = new ConfigService({
    store,
    logger,
    loaded: { config: loaded, overrides, pinned },
    active: mergeConfig(loaded, validatePatch(options.replaced ?? {})),
    hostCheck: options.hostCheck ?? new FakeHostCheck(),
  });
  return { config, store, logger };
}

describe('ConfigService', () => {
  it('saves only the file settings plus the patch and logs that it applies on the next start', async () => {
    const { config, store, logger } = setup({
      file: { log: { level: 'debug' } },
      overrides: { buffer: { maxEntries: 50 } },
      pinned: ['buffer.maxEntries'],
    });

    const next = await config.update({ playwright: { port: 9000 } });

    expect(next.playwright.port).toBe(9000);
    expect(next.buffer.maxEntries).toBe(50);
    expect(config.get().playwright.port).toBe(3000);
    expect(store.saved).toEqual({ log: { level: 'debug' }, playwright: { port: 9000 } });
    expect(logger.lines).toEqual(['info playwright.port: 3000 → 9000 on the next start']);
  });

  it('logs what the store warns about while saving', async () => {
    const logger = new MemoryLogger();
    const config = new ConfigService({
      store: {
        location: 'x',
        load: () => Promise.resolve(undefined),
        save: (_file, onWarning) => {
          onWarning?.('kept the broken file');
          return Promise.resolve();
        },
      },
      logger,
      loaded: loadedDefaults,
      active: DEFAULT_CONFIG,
      hostCheck: new FakeHostCheck(),
    });

    await config.update({ playwright: { port: 9000 } });

    expect(logger.lines).toContain('warn kept the broken file');
  });

  it('keeps the unknown settings of the file in every save', async () => {
    const store = new MemoryConfigStore({
      log: { level: 'debug', colour: false },
      auth: { token: 'x' },
    });
    const config = new ConfigService({
      store,
      logger: new MemoryLogger(),
      loaded: loadedDefaults,
      active: DEFAULT_CONFIG,
      hostCheck: new FakeHostCheck(),
    });

    await config.update({ playwright: { port: 9000 } });
    await config.update({ log: { level: 'warn' } });

    expect(store.saved).toEqual({
      log: { level: 'warn', colour: false },
      auth: { token: 'x' },
      playwright: { port: 9000 },
    });
    await expect(config.update({ auth: {} })).rejects.toMatchObject({
      details: { field: 'auth' },
    });
  });

  it('starts the next update from the saved settings, not the ones in use', async () => {
    const { config } = setup();
    await config.update({ tcp: { port: 4450 } });
    const next = await config.update({ http: { port: 5152 } });
    expect(next.tcp.port).toBe(4450);
    expect(next.http.port).toBe(5152);
    expect(config.get().tcp.port).toBe(4449);
  });

  it('rejects an invalid patch with the field and changes nothing', async () => {
    const { config, store } = setup();
    await expect(config.update({ buffer: { maxEntries: 0 } })).rejects.toMatchObject({
      kind: 'invalid',
      details: { field: 'buffer.maxEntries' },
    });
    expect(store.saved).toBeUndefined();
    expect(config.get()).toEqual(DEFAULT_CONFIG);
  });

  it('does nothing for a patch that changes nothing', async () => {
    const { config, store, logger } = setup({ file: { buffer: { maxEntries: 10000 } } });
    await config.update({ buffer: { maxEntries: 10000 } });
    expect(store.saved).toBeUndefined();
    expect(logger.lines).toEqual([]);
  });

  it('changes nothing when the config file cannot be saved', async () => {
    const { config, store, logger } = setup();
    store.failSave = true;

    await expect(config.update({ buffer: { maxEntries: 5 } })).rejects.toMatchObject({
      kind: 'config-file',
      message: 'Cannot write the config file memory:config.json: disk full',
    });
    store.failSave = false;
    // The failed update is not part of the next one.
    expect((await config.update({ playwright: { port: 1 } })).buffer.maxEntries).toBe(10000);
    expect(logger.lines).toEqual(['info playwright.port: 3000 → 1 on the next start']);
  });

  it('runs one update at a time, each starting from the one before', async () => {
    const { config } = setup();
    const results = await Promise.all([
      config.update({ playwright: { port: 1 } }),
      config.update({ buffer: { maxEntries: 5 } }),
      config.update({ playwright: { port: 2 } }),
    ]);
    expect(results.map((c) => [c.playwright.port, c.buffer.maxEntries])).toEqual([
      [1, 10000],
      [1, 5],
      [2, 5],
    ]);
  });

  it('keeps working after a failed update', async () => {
    const { config } = setup();
    await expect(config.update({ nope: {} })).rejects.toThrow(AppError);
    expect((await config.update({ playwright: { port: 1 } })).playwright.port).toBe(1);
  });

  it('warns when a flag or env var overrides the saved setting on the next start', async () => {
    const { config, store, logger } = setup({
      overrides: { playwright: { port: 5000 } },
      pinned: ['playwright.port'],
    });
    const next = await config.update({ playwright: { port: 4450 } });
    expect(next.playwright.port).toBe(5000);
    expect(await config.getSaved()).toEqual(next);
    expect(store.saved).toEqual({ playwright: { port: 4450 } });
    expect(logger.lines).toEqual([
      'warn playwright.port: saved to memory:config.json, but --playwright.port overrides it on the next start',
    ]);
  });

  it('checks a patch against the saved settings without saving it', async () => {
    const { config, store } = setup();
    await config.update({ http: { port: 6000 } });
    expect(() => config.check({ tcp: { port: 5151 } })).not.toThrow();
    expect(() => config.check({ tcp: { port: 6000 } })).toThrow(
      'tcp.port: port 6000 is already used by http.port',
    );
    expect(() => config.check({ tcp: { port: -1 } })).toThrow(AppError);
    expect(store.saved).toEqual({ http: { port: 6000 } });
  });

  it('saves on top of the file as it is now, not as it was at the start', async () => {
    const { config, store } = setup({ file: { log: { level: 'debug' } } });
    store.saved = { log: { level: 'debug' }, tcp: { port: 5000 }, auth: { token: 'x' } } as never;

    const next = await config.update({ playwright: { port: 9000 } });

    expect(store.saved).toEqual({
      log: { level: 'debug' },
      tcp: { port: 5000 },
      playwright: { port: 9000 },
      auth: { token: 'x' },
    });
    expect(next.tcp.port).toBe(5000);
    expect((await config.getSaved()).tcp.port).toBe(5000);
    expect(config.get().tcp.port).toBe(4449);
  });

  it('checks the ports of a patch against the file as it is now', async () => {
    const { config, store } = setup();
    store.saved = { http: { port: 6000 } };

    await expect(config.update({ tcp: { port: 6000 } })).rejects.toThrow(AppError);
  });

  it.each<[string, ConfigPatch, ConfigField, ConfigPatch, string]>([
    [
      'a port a flag keeps for another listener',
      { http: { port: 6000 } },
      'http.port',
      { http: { port: 7000 }, tcp: { port: 6000 } },
      'port 6000 is already used by http.port',
    ],
    [
      'the port of a service a flag keeps enabled',
      { playwright: { enabled: true } },
      'playwright.enabled',
      { playwright: { enabled: false }, tcp: { port: 3000 } },
      'port 3000 is already used by playwright.port',
    ],
  ])('refuses %s, and writes nothing', async (_name, overrides, pinned, patch, message) => {
    const { config, store } = setup({ overrides, pinned: [pinned] });

    await expect(config.update(patch)).rejects.toMatchObject({
      kind: 'invalid',
      message: expect.stringContaining(message) as string,
      details: { field: 'tcp.port' },
    });
    expect(store.saved).toBeUndefined();
  });

  it('refuses a patch whose own ports collide, also if a flag hides that', async () => {
    const { config, store } = setup({ overrides: { http: { port: 7000 } }, pinned: ['http.port'] });

    await expect(
      config.update({ http: { port: 6000 }, tcp: { port: 6000 } }),
    ).rejects.toMatchObject({ kind: 'invalid' });
    expect(store.saved).toBeUndefined();
  });

  it('blames the file if a patch of a pinned port does not resolve its collision', async () => {
    const { config, store } = setup({ overrides: { tcp: { port: 6000 } }, pinned: ['tcp.port'] });
    store.saved = { http: { port: 6000 } };

    await expect(config.update({ tcp: { port: 4450 } })).rejects.toMatchObject({
      kind: 'config-file',
    });
    expect(store.saved).toEqual({ http: { port: 6000 } });
  });

  it('keeps a flag or variable pinned to its value from the start', async () => {
    const { config, store } = setup({ overrides: { tcp: { port: 7000 } }, pinned: ['tcp.port'] });
    store.saved = { tcp: { port: 5000 } };

    const next = await config.update({ playwright: { port: 9000 } });

    expect(next.tcp.port).toBe(7000);
    expect(store.saved).toEqual({ tcp: { port: 5000 }, playwright: { port: 9000 } });
  });

  it('refuses to save over a file that is not valid now, and writes nothing', async () => {
    const { config, store } = setup();
    store.saved = { tcp: { port: -1 } };

    await expect(config.update({ playwright: { port: 9000 } })).rejects.toMatchObject({
      kind: 'config-file',
      message: expect.stringContaining('tcp.port: must be a whole number') as string,
      details: { file: 'memory:config.json', field: 'tcp.port' },
    });
    expect(store.saved).toEqual({ tcp: { port: -1 } });
    expect((await config.getSaved()).playwright.port).toBe(3000);
  });

  it('blames the file for ports that collide in it, unless the patch resolves that', async () => {
    const { config, store } = setup();
    store.saved = { tcp: { port: 5151 }, http: { port: 5151 } };

    await expect(config.update({ buffer: { maxEntries: 5 } })).rejects.toMatchObject({
      kind: 'config-file',
      details: { file: 'memory:config.json', field: 'http.port' },
    });
    await expect(config.update({ tcp: { port: -1 } })).rejects.toMatchObject({ kind: 'invalid' });

    expect((await config.update({ tcp: { port: 4449 } })).tcp.port).toBe(4449);
  });

  it('says why when the file cannot be read', async () => {
    const { config, store } = setup();
    store.failLoad = true;
    await expect(config.update({ playwright: { port: 9000 } })).rejects.toMatchObject({
      kind: 'config-file',
      message: 'Cannot read the config file memory:config.json: locked',
      details: { file: 'memory:config.json' },
    });
  });

  it('passes on a failure that is not about the file as it is', async () => {
    const { config, store } = setup();
    const bug = new TypeError('a bug');
    store.load = () => Promise.reject(bug);
    await expect(config.update({ playwright: { port: 9000 } })).rejects.toBe(bug);
  });

  it('rejects a changed host this machine cannot listen on, naming the field', async () => {
    const hostCheck = new FakeHostCheck(['203.0.113.9']);
    const { config, store } = setup({ hostCheck });

    await expect(config.update({ http: { host: '203.0.113.9' } })).rejects.toMatchObject({
      details: { field: 'http.host' },
    });
    await expect(config.update({ tcp: { host: '203.0.113.9' } })).rejects.toMatchObject({
      details: { field: 'tcp.host' },
    });
    expect(store.saved).toBeUndefined();

    await config.update({ http: { host: '127.0.0.1' } });
    expect(store.saved).toEqual({ http: { host: '127.0.0.1' } });
  });

  it('does not check a host the patch leaves as it is', async () => {
    const hostCheck = new FakeHostCheck(['0.0.0.0']);
    const { config } = setup({ hostCheck });

    await config.update({ http: { host: DEFAULT_CONFIG.http.host }, playwright: { port: 9000 } });

    expect(hostCheck.checked).toEqual([]);
  });

  it('shows the saved host, not the one that replaces it for this run', async () => {
    const { config } = setup({
      file: { http: { host: '203.0.113.9' } },
      replaced: { http: { host: '127.0.0.1' } },
    });
    expect(config.get().http.host).toBe('127.0.0.1');
    expect((await config.getSaved()).http.host).toBe('203.0.113.9');

    await config.update({ log: { level: 'debug' } });
    expect((await config.getSaved()).http.host).toBe('203.0.113.9');
  });

  it('shows an edit of the file made while the bridge runs', async () => {
    const { config, store } = setup({
      overrides: { playwright: { port: 7000 } },
      pinned: ['playwright.port'],
    });
    expect((await config.getSaved()).tcp.port).toBe(4449);

    store.saved = { tcp: { port: 5000 }, playwright: { port: 6000 } };

    const saved = await config.getSaved();
    expect(saved.tcp.port).toBe(5000);
    expect(saved.playwright.port).toBe(7000);
    expect(config.get().tcp.port).toBe(4449);
  });

  it('shows the last settings read while the file is invalid or unreadable', async () => {
    const { config, store, logger } = setup();
    store.saved = { tcp: { port: 5000 } };
    await config.getSaved();

    store.saved = { tcp: { port: -1 } };
    expect((await config.getSaved()).tcp.port).toBe(5000);
    store.failLoad = true;
    expect((await config.getSaved()).tcp.port).toBe(5000);

    expect(logger.lines).toEqual([
      expect.stringContaining('tcp.port: must be a whole number'),
      'warn Cannot read the config file memory:config.json: locked; the saved view shows the last settings that could be read',
    ]);
  });

  it('passes on a failure to read that is not about the file', async () => {
    const { config, store } = setup();
    const bug = new TypeError('a bug');
    store.load = () => Promise.reject(bug);
    await expect(config.getSaved()).rejects.toBe(bug);
  });

  it('uses a TCP port now without saving it or changing another setting', async () => {
    const { config, store } = setup();
    const before = config.get();
    config.useTcpPort(4450);
    expect(config.get()).toEqual({ ...before, tcp: { ...before.tcp, port: 4450 } });
    expect((await config.getSaved()).tcp.port).toBe(4449);
    expect(store.saved).toBeUndefined();
  });

  it('does not log a saved setting that is in use already', async () => {
    const { config, logger } = setup();
    config.useTcpPort(4450);
    await config.update({ tcp: { port: 4450 } });
    expect((await config.getSaved()).tcp.port).toBe(4450);
    expect(logger.lines).toEqual([]);
  });
});
