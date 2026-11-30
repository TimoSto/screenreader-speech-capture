import { API_VERSION } from '@screenreader-speech-capture/shared';
import { expect, it, vi } from 'vitest';
import { runBridge } from '../support/bridge-process.js';
import { connectVoice, speak } from '../support/voice.js';
import { getStatus, startSession, startTestBridge, waitForSpeech } from './helpers.js';

const timestamp = expect.any(String) as string;
const flag = expect.any(Boolean) as boolean;

it('GET /status reports the versions, the listener and an idle bridge', async () => {
  const bridge = await startTestBridge();
  // The package version, as the CLI itself prints it.
  const version = (await runBridge({ args: ['--version'] })).stdout.trim();

  const status = await getStatus(bridge);

  expect(status).toMatchObject({
    bridge: { version, apiVersion: API_VERSION, state: 'ready', startedAt: timestamp },
    tcp: {
      listening: true,
      host: '127.0.0.1',
      port: bridge.tcpPort,
      encoding: 'windows-1252',
      connections: [],
      lastSpeechAt: null,
    },
    buffer: { size: 0, maxEntries: 10_000, firstSeq: null, lastSeq: null },
    session: { current: null, count: 0 },
    // Whether they work depends on the machine.
    input: { native: { available: flag }, focus: { available: flag } },
  });
  for (const service of [status.playwright, status.mcp]) {
    expect(service).toMatchObject({
      state: 'stopped',
      restarts: 0,
      exitCode: null,
      lastError: null,
    });
  }
});

it('GET /status reports the buffer and the current session', async () => {
  const bridge = await startTestBridge();
  await speak(bridge.tcpPort, ['outside']);
  await waitForSpeech(bridge, 'outside');
  const started = await startSession(bridge, 'checkout');
  await speak(bridge.tcpPort, ['inside']);
  const { entries } = await waitForSpeech(bridge, 'inside');

  const status = await getStatus(bridge);

  expect(status.session).toMatchObject({
    current: { id: started.id, name: 'checkout', endedAt: null, entries: 1 },
    count: 1,
  });
  expect(status.buffer).toEqual({
    size: 2,
    maxEntries: 10_000,
    firstSeq: entries[0]!.seq,
    lastSeq: entries[1]!.seq,
  });
});

it('a connected voice is listed in the status until it leaves', async () => {
  const bridge = await startTestBridge();
  const voice = await connectVoice(bridge.tcpPort, { voice: 'open' });
  voice.say('hello');
  const [entry] = (await waitForSpeech(bridge, 'hello')).entries;

  const connected = (await getStatus(bridge)).tcp;

  expect(connected.connections).toEqual([
    { id: entry!.connectionId, voice: 'open', connectedAt: timestamp },
  ]);
  expect(connected.lastSpeechAt).toBe(entry!.receivedAt);

  await voice.close();

  // The bridge may notice the closed connection a moment later.
  await vi.waitFor(async () => expect((await getStatus(bridge)).tcp.connections).toEqual([]), {
    timeout: 5_000,
  });
  expect((await getStatus(bridge)).tcp.lastSpeechAt).toBe(entry!.receivedAt);
});
