import { API_PREFIX, CLIENT_HEADER } from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { FakeWindowSystem, MemoryConfigStore, RecordingInputInjector } from './fakes.js';
import { start } from './helpers.js';

// The widest requests API v1 takes, sent to a real bridge. The application and the domain enforce
// the ranges, not the schemas, so the frozen schemas (`shared/src/openapi/freeze-requests.test.ts`)
// alone don't show that a bridge still accepts them. The numbers are written out on purpose: they
// must not follow `API_LIMITS` or `CONFIG_LIMITS`. Raising one is fine, lowering one breaks clients.

const LABEL = 'x'.repeat(1000);
const KEYS = '/input/keys';
/** Ends at once, whatever else it asks for. */
const NO_TIME = { timeoutMs: 0 };

/** A bridge that can't touch the real desktop. */
async function safeBridge() {
  const bridge = await start(
    {},
    {
      inputInjector: new RecordingInputInjector(),
      windowSystem: new FakeWindowSystem(),
      store: new MemoryConfigStore(),
    },
  );
  const send = (method: string, path: string, body?: unknown, headers = {}, signal?: AbortSignal) =>
    fetch(`http://127.0.0.1:${bridge.httpPort}${API_PREFIX}${path}`, {
      method,
      headers: body === undefined ? headers : { 'content-type': 'application/json', ...headers },
      ...(body !== undefined && { body: JSON.stringify(body) }),
      ...(signal && { signal }),
    });
  return { send };
}

describe('the widest requests', () => {
  it.each<[string, string, string, unknown?]>([
    ['the smallest limit', 'GET', '/speech?since=0&limit=1'],
    ['the largest limit', 'GET', '/speech?limit=10000'],
    ['the longest regex', 'GET', `/speech/wait?timeoutMs=0&regex=${'x'.repeat(500)}`],
    ['the longest label to look for', 'GET', `/markers/latest?label=${LABEL}`],
    ['the longest marker', 'POST', '/markers', { label: ` ${LABEL} `, level: 'error' }],
    ['the longest session labels', 'POST', '/sessions', { name: LABEL, run: LABEL }],
    ['the smallest coordinates', 'POST', '/input/click', { x: -100_000, y: -100_000 }],
    ['the largest coordinates', 'POST', '/input/click', { x: 100_000, y: 100_000 }],
    ['the most keys', 'POST', KEYS, { keys: Array(100).fill('a'), delayMs: 0 }],
    ['the longest delay', 'POST', KEYS, { keys: 'a', delayMs: 10_000 }],
    [
      'the shortest capture',
      'POST',
      KEYS,
      { keys: 'a', capture: { ...NO_TIME, quietForMs: 1, firstWithinMs: 0, settleMs: 0 } },
    ],
    [
      'the longest pauses of a capture',
      'POST',
      KEYS,
      {
        keys: 'a',
        capture: { ...NO_TIME, quietForMs: 60_000, firstWithinMs: 300_000, settleMs: 60_000 },
      },
    ],
    [
      'the longest capture',
      'POST',
      KEYS,
      { keys: 'a', capture: { timeoutMs: 300_000, firstWithinMs: 0 } },
    ],
    [
      'the smallest settings',
      'PUT',
      '/config',
      {
        tcp: { port: 0, maxLineBytes: 1024 },
        http: { port: 0 },
        playwright: { port: 1 },
        buffer: { maxEntries: 1 },
      },
    ],
    [
      'the largest settings',
      'PUT',
      '/config',
      {
        tcp: { port: 65_535, maxLineBytes: 16_777_216 },
        http: { port: 65_534, allowedHosts: ['*'] },
        playwright: { port: 65_533, version: '1.62.0-beta-1' },
        buffer: { maxEntries: 1_000_000 },
      },
    ],
  ])('takes %s', async (_name, method, path, body) => {
    const { send } = await safeBridge();
    const response = await send(method, path, body);
    expect(response.ok, await response.text()).toBe(true);
  });

  it('takes the longest wait', async () => {
    const { send } = await safeBridge();
    // One out of range is refused at once; one that is accepted goes on until the abort.
    const signal = AbortSignal.timeout(200);
    await expect(
      send('GET', '/speech/wait?contains=x&timeoutMs=300000', undefined, {}, signal),
    ).rejects.toMatchObject({ name: 'TimeoutError' });
  });

  it('takes the longest window title to look for', async () => {
    const { send } = await safeBridge();
    const response = await send('POST', '/input/focus', {
      target: 'playwright',
      title: 'x'.repeat(200),
    });
    // No browser runs here: only a refused title would be a 400.
    expect(response.status, await response.text()).not.toBe(400);
  });

  it('takes the longest client name', async () => {
    const { send } = await safeBridge();
    const response = await send('POST', '/sessions', { name: 'x' }, { [CLIENT_HEADER]: LABEL });
    expect(response.status, await response.text()).toBe(201);
  });
});
