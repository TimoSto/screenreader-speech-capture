import type {
  ConfigDto,
  ConfigOverridesDto,
  ErrorBodyDto,
  StatusDto,
} from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { MemoryConfigStore } from './fakes.js';
import { eventually, send, start, api, captureLog, json, put } from './helpers.js';
import { ConfigError, startBridge } from '../src/main.js';

describe('PUT /api/v1/config', () => {
  it('rejects invalid values with the field and a body that is not JSON', async () => {
    const bridge = await start();
    const invalid = await put(bridge, '/config', { tcp: { port: 70000 } });
    expect(invalid.status).toBe(400);
    // The request check only refuses unknown fields; the domain checks the values, in its words.
    expect((await json<ErrorBodyDto>(invalid)).error).toMatchObject({
      message: 'tcp.port: must be a whole number from 0 to 65535',
      details: { field: 'tcp.port' },
    });

    const unknown = await put(bridge, '/config', { tcp: { nope: 1 } });
    expect((await json<ErrorBodyDto>(unknown)).error.details).toEqual({ field: 'tcp.nope' });

    const text = await put(
      bridge,
      '/config',
      { buffer: { maxEntries: 5 } },
      { 'content-type': 'text/plain' },
    );
    expect(text.status).toBe(415);
    expect((await json<ErrorBodyDto>(text)).error.details).toEqual({ field: 'content-type' });
  });

  it('keeps what the file got since the start, and rejects a host it cannot listen on', async () => {
    const store = new MemoryConfigStore();
    const bridge = await start({}, { store });
    store.saved = { log: { level: 'debug' } };

    const ok = await put(bridge, '/config', { buffer: { maxEntries: 5 } });
    expect(ok.status).toBe(200);
    expect(store.saved).toEqual({ log: { level: 'debug' }, buffer: { maxEntries: 5 } });

    const bad = await put(bridge, '/config', { http: { host: '203.0.113.9' } });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(await bad.json())).toContain('http.host');
    expect(store.saved).toEqual({ log: { level: 'debug' }, buffer: { maxEntries: 5 } });
  });

  it('says why it refuses a save when the config file is invalid', async () => {
    const store = new MemoryConfigStore();
    const bridge = await start({}, { store });
    store.saved = { tcp: { port: -1 } };

    const response = await put(bridge, '/config', { buffer: { maxEntries: 5 } });
    expect(response.status).toBe(409);
    expect((await json<ErrorBodyDto>(response)).error).toMatchObject({
      code: 'CONFIG_FILE_UNUSABLE',
      message: expect.stringContaining('tcp.port: must be a whole number') as string,
      details: { file: 'memory:config.json', field: 'tcp.port' },
    });
    expect(store.saved).toEqual({ tcp: { port: -1 } });
  });

  it('saves settings for the next start and keeps the running ones', async () => {
    const store = new MemoryConfigStore();
    const bridge = await start({}, { store });
    const response = await put(bridge, '/config', {
      tcp: { encoding: 'utf-8' },
      buffer: { maxEntries: 5 },
    });
    expect(response.status).toBe(200);
    // The answer is what the next start will use, `GET` what runs now.
    const body = await json<ConfigDto>(response);
    expect(body.tcp.encoding).toBe('utf-8');
    expect(body.buffer.maxEntries).toBe(5);
    // The ports the test passes like flags are not written to the file.
    expect(store.saved).toEqual({ tcp: { encoding: 'utf-8' }, buffer: { maxEntries: 5 } });

    const current = await json<ConfigDto>(await fetch(api(bridge, '/config')));
    expect(current.tcp.encoding).toBe('windows-1252');
    expect(current.buffer.maxEntries).toBe(10000);
    const status = await json<StatusDto>(await fetch(api(bridge, '/status')));
    expect(status.buffer.maxEntries).toBe(10000);

    // Still decoded with the encoding of the start.
    await send(bridge.tcpPort, Buffer.from([0x4d, 0xe4, 0x72, 0x7a, 0x0d, 0x0a]));
    const entries = await eventually(
      () => bridge.speech.list().entries,
      (list) => list.length === 1,
    );
    expect(entries[0]!.text).toBe('März');

    // The next start takes it. The answer of a GET can be sent back as it is.
    const next = await start({}, { store });
    const after = await json<ConfigDto>(await fetch(api(next, '/config')));
    expect(after.tcp.encoding).toBe('utf-8');
    expect(after.buffer.maxEntries).toBe(5);
    expect((await put(next, '/config', after)).status).toBe(200);
  });

  it('PUT answers 409 with the reason when the file cannot be written', async () => {
    const store = new MemoryConfigStore();
    const bridge = await start({}, { store });
    store.failSave = true;
    const response = await put(bridge, '/config', { buffer: { maxEntries: 5 } });
    expect(response.status).toBe(409);
    expect((await json<ErrorBodyDto>(response)).error).toEqual({
      code: 'CONFIG_FILE_UNUSABLE',
      message: 'Cannot write the config file memory:config.json: disk full',
      details: { file: 'memory:config.json' },
    });
  });

  it('GET ?view=saved shows what the next start will use, GET alone what runs', async () => {
    const bridge = await start({}, { store: new MemoryConfigStore() });
    const before = await json<ConfigDto>(await fetch(api(bridge, '/config?view=saved')));
    expect(before).toEqual(await json<ConfigDto>(await fetch(api(bridge, '/config'))));

    await put(bridge, '/config', { buffer: { maxEntries: 5 } });
    // Still there after "a reload": the saved view needs no PUT.
    const saved = await json<ConfigDto>(await fetch(api(bridge, '/config?view=saved')));
    expect(saved.buffer.maxEntries).toBe(5);
    const active = await json<ConfigDto>(await fetch(api(bridge, '/config?view=active')));
    expect(active.buffer.maxEntries).toBe(10000);
  });

  it('rejects an unknown view', async () => {
    const bridge = await start();
    const response = await fetch(api(bridge, '/config?view=next'));
    expect(response.status).toBe(400);
    expect((await json<ErrorBodyDto>(response)).error.details).toEqual({ field: 'view' });
  });

  it('GET /config/overrides names the settings a flag or variable sets', async () => {
    const bridge = await start({ log: { level: 'info' } });
    const body = await json<ConfigOverridesDto>(await fetch(api(bridge, '/config/overrides')));
    expect(body.overrides['log.level']).toBe('a flag or environment variable');
    // The ports a test passes like flags are overrides too.
    expect(Object.keys(body.overrides)).toContain('tcp.port');
    // A setting nobody pins is not listed.
    expect(body.overrides['buffer.maxEntries']).toBeUndefined();
  });

  it('warns when a flag or env var will override the saved setting on the next start', async () => {
    const { lines, sinks } = captureLog();
    const bridge = await start({ log: { level: 'info' } }, { sinks });
    expect((await put(bridge, '/config', { log: { level: 'warn' } })).status).toBe(200);
    expect(lines.filter((line) => line.includes('WARN'))).toEqual([
      expect.stringMatching(
        /^\[config\] .* WARN {2}log\.level: saved to memory:config\.json, but a flag or environment variable overrides it on the next start$/,
      ),
    ]);
  });
});

describe('config file at startup', () => {
  it('loads the file, lets flags win and warns about each overridden setting', async () => {
    const { lines, sinks } = captureLog();
    const store = new MemoryConfigStore({ buffer: { maxEntries: 42 }, log: { level: 'warn' } });
    const bridge = await start({ buffer: { maxEntries: 7 } }, { store, sinks });

    const config = await json<ConfigDto>(await fetch(api(bridge, '/config')));
    expect(config.buffer.maxEntries).toBe(7);
    expect(config.log.level).toBe('warn');
    expect(lines.filter((line) => line.includes('WARN'))).toEqual([
      expect.stringMatching(
        /^\[config\] .* WARN {2}buffer\.maxEntries: the config file sets 42, but a flag or environment variable sets 7, which wins$/,
      ),
    ]);
    expect(lines.some((line) => line.includes('config  memory:config.json'))).toBe(true);
  });

  it('ignores unknown settings in the file with a warning and keeps them on a save', async () => {
    const { lines, sinks } = captureLog();
    const store = new MemoryConfigStore({
      buffer: { maxEntries: 42, maxBytes: 1 },
      auth: { token: 'secret' },
    });
    const bridge = await start({}, { store, sinks });

    const config = await json<ConfigDto>(await fetch(api(bridge, '/config')));
    expect(config.buffer).toEqual({ maxEntries: 42 });
    expect(lines.filter((line) => line.includes('WARN'))).toEqual([
      expect.stringMatching(
        /^\[config\] .* WARN {2}buffer\.maxBytes: unknown setting in memory:config\.json, ignored$/,
      ),
      expect.stringMatching(/ WARN {2}auth: unknown setting in memory:config\.json, ignored$/),
    ]);
    // The value of a setting the bridge doesn't know isn't logged.
    expect(lines.join('\n')).not.toContain('secret');

    // A patch stays strict.
    expect((await put(bridge, '/config', { buffer: { maxBytes: 2 } })).status).toBe(400);
    expect((await put(bridge, '/config', { buffer: { maxEntries: 5 } })).status).toBe(200);
    expect(store.saved).toEqual({
      buffer: { maxEntries: 5, maxBytes: 1 },
      auth: { token: 'secret' },
    });
  });

  it('refuses to start with an invalid setting in the file, naming the file and the setting', async () => {
    const start = startBridge({
      version: '0.0.0-test',
      replacements: { sinks: [], configStore: new MemoryConfigStore({ tcp: { port: 'x' } }) },
    });
    await expect(start).rejects.toThrow(ConfigError);
    await expect(start).rejects.toThrow(
      'Invalid setting in the config file memory:config.json: tcp.port: must be a whole number',
    );
  });

  it('names the flag or variable of an invalid override', async () => {
    const start = startBridge({
      version: '0.0.0-test',
      replacements: { sinks: [], configStore: new MemoryConfigStore() },
      overrides: { tcp: { port: 70000 } },
      overrideSources: new Map([['tcp.port', '--tcp-port']]),
    });
    await expect(start).rejects.toThrow(
      'Invalid --tcp-port: tcp.port: must be a whole number from 0 to 65535',
    );
  });
});
