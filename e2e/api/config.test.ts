import fs from 'node:fs/promises';
import { expect, it } from 'vitest';
import { runBridge } from '../support/bridge-process.js';
import { speak } from '../support/voice.js';
import {
  expectError,
  getConfig,
  getOverrides,
  putConfig,
  restartTestBridge,
  startTestBridge,
  updateConfig,
  waitForSpeech,
} from './helpers.js';

const readJson = async (file: string): Promise<unknown> =>
  JSON.parse(await fs.readFile(file, 'utf8'));

it('flags win over variables, variables over the file and the file over the defaults', async () => {
  const bridge = await startTestBridge({
    config: {
      buffer: { maxEntries: 42 },
      tcp: { encoding: 'utf-8' },
      http: { allowedHosts: ['file.example'] },
    },
    env: { SR_SPEECH_TCP_ENCODING: 'windows-1250', SR_SPEECH_ALLOWED_HOSTS: 'env.example' },
    args: ['--allowed-hosts', 'flag.example'],
  });

  expect(await getConfig(bridge)).toMatchObject({
    // Nothing sets it: the default.
    tcp: { maxLineBytes: 16_384, encoding: 'windows-1250' },
    buffer: { maxEntries: 42 },
    http: { allowedHosts: ['flag.example'] },
  });
  const overrides = await getOverrides(bridge);
  expect(overrides).toMatchObject({
    'tcp.encoding': 'SR_SPEECH_TCP_ENCODING',
    'http.allowedHosts': '--allowed-hosts',
    // The harness's own flags are overrides too.
    'tcp.port': '--tcp-port',
  });
  // The file and the defaults don't override anything.
  expect(Object.keys(overrides)).not.toContain('buffer.maxEntries');
  expect(Object.keys(overrides)).not.toContain('tcp.maxLineBytes');
});

it('PUT /config saves to the file, and the saved settings apply after a restart', async () => {
  const bridge = await startTestBridge();
  const running = await getConfig(bridge);
  const patch = { buffer: { maxEntries: 2 }, tcp: { encoding: 'utf-8' } };

  const answer = await updateConfig(bridge, patch);

  // Only what was sent: nothing the flags set.
  expect(await readJson(bridge.configFile)).toEqual(patch);
  expect(answer).toMatchObject(patch);
  expect(await getConfig(bridge, 'saved')).toEqual(answer);
  expect(await getConfig(bridge)).toEqual(running);

  const restarted = await restartTestBridge(bridge);

  expect(await getConfig(restarted)).toMatchObject(patch);
  expect(await getConfig(restarted, 'saved')).toEqual(await getConfig(restarted));
  // Both settings are at work.
  await speak(restarted.tcpPort, ['one', 'two', 'Łódź'], { encoding: 'utf-8' });
  const { entries } = await waitForSpeech(restarted, 'Łódź');
  expect(entries.map((e) => e.text)).toEqual(['two', 'Łódź']);
});

it('an invalid PUT /config names the field and changes nothing', async () => {
  const bridge = await startTestBridge({ config: { buffer: { maxEntries: 42 } } });
  const file = await fs.readFile(bridge.configFile, 'utf8');

  // The valid half of the patch is not saved either.
  const response = await putConfig(bridge, { buffer: { maxEntries: 5 }, tcp: { port: 70_000 } });

  expect(await expectError(response, 400, 'INVALID_REQUEST')).toMatchObject({
    details: { field: 'tcp.port' },
  });
  expect(await fs.readFile(bridge.configFile, 'utf8')).toBe(file);
  expect((await getConfig(bridge, 'saved')).buffer.maxEntries).toBe(42);
});

it('PUT /config keeps what was changed in the file since the start', async () => {
  const bridge = await startTestBridge({ config: { buffer: { maxEntries: 42 } } });
  await fs.writeFile(
    bridge.configFile,
    JSON.stringify({ buffer: { maxEntries: 42 }, tcp: { encoding: 'utf-8' } }),
  );

  await updateConfig(bridge, { tcp: { maxLineBytes: 2048 } });

  expect(await readJson(bridge.configFile)).toEqual({
    buffer: { maxEntries: 42 },
    tcp: { encoding: 'utf-8', maxLineBytes: 2048 },
  });
});

it('PUT /config rejects a host the bridge cannot listen on and saves nothing', async () => {
  const bridge = await startTestBridge({ config: { buffer: { maxEntries: 42 } } });
  const file = await fs.readFile(bridge.configFile, 'utf8');

  const response = await putConfig(bridge, { http: { host: '203.0.113.9' } });

  expect(await expectError(response, 400, 'INVALID_REQUEST')).toMatchObject({
    details: { field: 'http.host' },
  });
  expect(await fs.readFile(bridge.configFile, 'utf8')).toBe(file);
});

it('starts on the default host when the saved one cannot be bound, and keeps the file', async () => {
  const bridge = await startTestBridge({ config: { tcp: { host: '203.0.113.9' } } });

  expect((await getConfig(bridge)).tcp.host).toBe('127.0.0.1');
  expect(await readJson(bridge.configFile)).toEqual({ tcp: { host: '203.0.113.9' } });
});

it('starts with settings it does not know in the file and keeps them on a save', async () => {
  const bridge = await startTestBridge({
    config: { buffer: { maxEntries: 42, maxBytes: 1 }, auth: { token: 'secret' } },
  });
  expect((await getConfig(bridge)).buffer.maxEntries).toBe(42);

  await updateConfig(bridge, { buffer: { maxEntries: 5 } });

  expect(await readJson(bridge.configFile)).toEqual({
    buffer: { maxEntries: 5, maxBytes: 1 },
    auth: { token: 'secret' },
  });
});

it('does not start with an invalid setting in the file, and exits with 2', async () => {
  const result = await runBridge({ config: { buffer: { maxEntries: 0 } } });

  expect(result.code).toBe(2);
  expect(result.stderr).toContain(
    `Invalid setting in the config file ${result.configFile}: buffer.maxEntries`,
  );
});
