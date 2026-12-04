import http from 'node:http';
import net from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  API_PREFIX,
  checkDto,
  InputCaptureSchema,
  type SpeechListDto,
  type StatusDto,
} from '@screenreader-speech-capture/shared';
import { DisabledInputInjector } from '../src/adapters/out/input/disabled-input-injector.js';
import { FakeWindowSystem, RecordingInputInjector } from './fakes.js';
import { eventually, send, start } from './helpers.js';

async function post(port: number, path: string, body: unknown, type = 'application/json') {
  return fetch(`http://127.0.0.1:${port}${API_PREFIX}${path}`, {
    method: 'POST',
    headers: { 'content-type': type },
    body: JSON.stringify(body),
  });
}

describe('native input API', () => {
  it('clicks at the given point', async () => {
    const inputInjector = new RecordingInputInjector();
    const bridge = await start({}, { inputInjector });
    const res = await post(bridge.httpPort, '/input/click', { x: 640, y: 12 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({});
    expect(inputInjector.calls).toEqual(['click left 640,12']);
  });

  it('presses a chord and a sequence', async () => {
    const inputInjector = new RecordingInputInjector();
    const bridge = await start({}, { inputInjector });
    expect((await post(bridge.httpPort, '/input/keys', { keys: 'Insert+T' })).status).toBe(200);
    expect(
      (await post(bridge.httpPort, '/input/keys', { keys: ['h', 'h'], delayMs: 0 })).status,
    ).toBe(200);
    expect(inputInjector.calls).toEqual(['down insert', 'tap t', 'up insert', 'tap h', 'tap h']);
  });

  it('names the window the input went to, with and without a capture', async () => {
    const windowSystem = new FakeWindowSystem();
    windowSystem.addWindow(42, 'Checkout - Chromium');
    const bridge = await start({}, { windowSystem });
    const window = { pid: 42, title: 'Checkout - Chromium' };
    for (const [path, body] of [
      ['/input/click', { x: 1, y: 1 }],
      ['/input/keys', { keys: 'a' }],
    ] as const) {
      expect(await (await post(bridge.httpPort, path, body)).json()).toEqual({ window });
      const captured = await post(bridge.httpPort, path, {
        ...body,
        capture: { firstWithinMs: 0 },
      });
      expect(await captured.json()).toMatchObject({ status: 'no-speech', window });
    }
    windowSystem.windows = [];
    const res = await post(bridge.httpPort, '/input/keys', { keys: 'a' });
    expect(await res.json()).toEqual({ window: null });
  });

  it.each([{}, { capture: {} }])(
    'answers 409 WRONG_WINDOW and sends nothing without the expected browser (%o)',
    async (extra) => {
      const inputInjector = new RecordingInputInjector();
      const windowSystem = new FakeWindowSystem();
      windowSystem.addWindow(42, 'Editor');
      const bridge = await start({}, { inputInjector, windowSystem });
      const res = await post(bridge.httpPort, '/input/keys', {
        keys: 'Enter',
        expectedTarget: 'mcp',
        ...extra,
      });
      expect(res.status).toBe(409);
      // Test bridges run without the services, so their browser can't be in front.
      expect(await res.json()).toMatchObject({
        error: {
          code: 'WRONG_WINDOW',
          details: { expectedTarget: 'mcp', sentChords: 0, totalChords: 1 },
        },
      });
      expect(inputInjector.calls).toEqual([]);
    },
  );

  it.each([
    ['/input/keys', { keys: 'a', expectedTarget: 'editor' }, 'expectedTarget'],
    ['/input/keys', { keys: 'a', expectedTarget: null }, 'expectedTarget'],
    // A click goes to the window at its point: no guard there.
    ['/input/click', { x: 1, y: 1, expectedTarget: 'mcp' }, 'expectedTarget'],
    ['/input/click', { x: 'a', y: 1 }, 'x'],
    ['/input/click', { x: 1, y: 1, button: 'back' }, 'button'],
    ['/input/keys', { keys: 'Hyper+T' }, 'keys'],
    ['/input/keys', { keys: 5 }, 'keys'],
    ['/input/keys', { keys: 'a', delayMs: 'x' }, 'delayMs'],
    ['/input/keys', { keys: 'a', capture: 1 }, 'capture'],
    ['/input/keys', { keys: 'a', capture: { quietForMs: 'x' } }, 'capture.quietForMs'],
    ['/input/click', { x: 1, y: 1, capture: { timeoutMs: -1 } }, 'capture.timeoutMs'],
    ['/input/keys', { keys: 'a', mark: 'no' }, 'mark'],
  ])('answers 400 for a bad body on %s', async (path, body, field) => {
    const inputInjector = new RecordingInputInjector();
    const bridge = await start({}, { inputInjector });
    const res = await post(bridge.httpPort, path, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      error: { code: 'INVALID_REQUEST', details: { field } },
    });
    expect(inputInjector.calls).toEqual([]);
  });

  it('requires a JSON content type', async () => {
    const bridge = await start({}, { inputInjector: new RecordingInputInjector() });
    const res = await post(bridge.httpPort, '/input/keys', { keys: 'a' }, 'text/plain');
    expect(res.status).toBe(400);
  });

  it('answers 409 INPUT_DISABLED when input is not available', async () => {
    const bridge = await start({}, { inputInjector: new DisabledInputInjector('no robotjs') });
    for (const [path, body] of [
      ['/input/click', { x: 1, y: 1 }],
      ['/input/keys', { keys: 'a' }],
    ] as const) {
      const res = await post(bridge.httpPort, path, body);
      expect(res.status).toBe(409);
      expect(await res.json()).toEqual({
        error: { code: 'INPUT_DISABLED', message: 'Native input is not available: no robotjs' },
      });
    }
    const status = await fetch(`http://127.0.0.1:${bridge.httpPort}${API_PREFIX}/status`);
    expect(((await status.json()) as StatusDto).input.native).toEqual({
      available: false,
      backend: null,
      reason: 'no robotjs',
    });
  });

  it('answers with the speech the keys caused when asked to capture', async () => {
    const inputInjector = new RecordingInputInjector();
    const bridge = await start({}, { inputInjector });
    await send(bridge.tcpPort, 'before\r\n');
    // The speech arrives while the bridge is capturing, as the screen reader's would.
    let spoken: Promise<void> | undefined;
    const original = inputInjector.keyTap.bind(inputInjector);
    inputInjector.keyTap = (key) => {
      spoken = send(bridge.tcpPort, 'Heading level 1, Welcome\r\n');
      return original(key);
    };
    const res = await post(bridge.httpPort, '/input/keys', {
      keys: 'h',
      capture: { quietForMs: 100, firstWithinMs: 2000 },
    });
    await spoken;
    expect(res.status).toBe(200);
    const check = checkDto(InputCaptureSchema, await res.json());
    if (!check.ok) throw new Error(`${check.field}: ${check.message}`);
    expect(check.value).toMatchObject({ status: 'silent', startSeq: 2, omitted: 0 });
    expect(check.value.entries.map((e) => e.text)).toEqual(['Heading level 1, Welcome']);
    expect(inputInjector.calls).toEqual(['tap h']);
  });

  it('answers no-speech for a click nothing announces', async () => {
    const inputInjector = new RecordingInputInjector();
    const bridge = await start({}, { inputInjector });
    const res = await post(bridge.httpPort, '/input/click', {
      x: 5,
      y: 6,
      capture: { firstWithinMs: 50 },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: 'no-speech',
      startSeq: 1,
      entries: [],
      omitted: 0,
      truncated: false,
    });
    expect(inputInjector.calls).toEqual(['click left 5,6']);
  });

  it('puts a marker into the speech log for input, unless the request says mark: false', async () => {
    const bridge = await start({}, { inputInjector: new RecordingInputInjector() });
    await post(bridge.httpPort, '/input/keys', { keys: 'Insert+T' });
    await post(bridge.httpPort, '/input/click', { x: 5, y: 6, button: 'right' });
    await post(bridge.httpPort, '/input/keys', { keys: 'a', mark: false });
    await post(bridge.httpPort, '/input/click', { x: 5, y: 6, mark: false });
    const res = await fetch(`http://127.0.0.1:${bridge.httpPort}${API_PREFIX}/speech`);
    const { entries } = (await res.json()) as SpeechListDto;
    expect(entries.map((e) => `${e.kind} ${e.text}`)).toEqual([
      'marker keys: Insert+T',
      'marker click: right 5,6',
    ]);
  });

  it('answers 409 INPUT_DISABLED for a capture when input is not available', async () => {
    const bridge = await start({}, { inputInjector: new DisabledInputInjector('no robotjs') });
    const res = await post(bridge.httpPort, '/input/keys', { keys: 'a', capture: {} });
    expect(res.status).toBe(409);
  });

  it('POST /input/focus checks the body and answers 404 when the service is not running', async () => {
    const bridge = await start({}, { inputInjector: new RecordingInputInjector() });
    const bad = await post(bridge.httpPort, '/input/focus', { target: 'firefox' });
    expect(bad.status).toBe(400);
    expect(await bad.json()).toMatchObject({ error: { details: { field: 'target' } } });
    const longTitle = await post(bridge.httpPort, '/input/focus', {
      target: 'playwright',
      title: 'x'.repeat(201),
    });
    expect(longTitle.status).toBe(400);
    const res = await post(bridge.httpPort, '/input/focus', { target: 'mcp' });
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({
      error: { code: 'NOT_FOUND', message: 'Playwright MCP is not running' },
    });
  });
});

describe('native input of a client that left', () => {
  /** A request that stays open, so the test can hang up. */
  function open(port: number, path: string, body: unknown): http.ClientRequest {
    const request = http.request({
      host: '127.0.0.1',
      port,
      path: API_PREFIX + path,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      agent: false,
    });
    // Hanging up fails the request, which is what the test does on purpose.
    request.on('error', () => {});
    request.end(JSON.stringify(body));
    return request;
  }

  /** A bridge whose debug log is kept, to see that it noticed a hang-up. */
  async function observed() {
    const lines: string[] = [];
    const inputInjector = new RecordingInputInjector();
    const bridge = await start(
      { log: { level: 'debug' } },
      {
        inputInjector,
        sinks: [{ colour: false, speech: false, write: (line) => void lines.push(line) }],
      },
    );
    const noticed = () =>
      eventually(
        () => lines.some((line) => line.includes('the client hung up before the answer')),
        Boolean,
      );
    return { bridge, inputInjector, lines, noticed };
  }

  const sent = (injector: RecordingInputInjector, count: number) =>
    eventually(
      () => injector.calls,
      (calls) => calls.length >= count,
    );

  it.each([
    ['without a capture', {}],
    ['with a capture', { capture: {} }],
  ])('sends no further chord %s', async (_name, extra) => {
    const { bridge, inputInjector, lines, noticed } = await observed();
    const request = open(bridge.httpPort, '/input/keys', {
      keys: ['a', 'b'],
      delayMs: 10_000,
      ...extra,
    });
    await sent(inputInjector, 1);
    request.destroy();
    expect(await noticed()).toBe(true);
    // The queue is free again at once.
    expect((await post(bridge.httpPort, '/input/keys', { keys: 'z' })).status).toBe(200);
    expect(inputInjector.calls).toEqual(['tap a', 'tap z']);
    expect(lines.some((line) => line.includes('keys a b: 1 of 2 chords sent'))).toBe(true);
  });

  it.each<[string, string, unknown]>([
    ['keys', '/input/keys', { keys: 'b' }],
    ['keys with a capture', '/input/keys', { keys: 'b', capture: {} }],
    ['a click', '/input/click', { x: 1, y: 2 }],
  ])('drops %s that waited in the queue', async (_name, path, body) => {
    const { bridge, inputInjector, noticed } = await observed();
    let release!: () => void;
    const released = new Promise<void>((resolve) => (release = resolve));
    const tap = inputInjector.keyTap.bind(inputInjector);
    inputInjector.keyTap = async (key) => {
      await tap(key);
      if (key === 'a') await released;
    };
    const first = post(bridge.httpPort, '/input/keys', { keys: 'a' });
    await sent(inputInjector, 1);
    const queued = open(bridge.httpPort, path, body);
    // Time to arrive: the bridge says nothing about a request that waits.
    await new Promise((resolve) => setTimeout(resolve, 100));
    queued.destroy();
    expect(await noticed()).toBe(true);
    release();
    expect((await first).status).toBe(200);
    await post(bridge.httpPort, '/input/keys', { keys: 'z' });
    expect(inputInjector.calls).toEqual(['tap a', 'tap z']);
  });

  it('drops both of two pipelined requests', async () => {
    const { bridge, inputInjector } = await observed();
    const body = JSON.stringify({ keys: ['a', 'b'], delayMs: 10_000 });
    const request =
      `POST ${API_PREFIX}/input/keys HTTP/1.1\r\nhost: 127.0.0.1:${bridge.httpPort}\r\n` +
      `content-type: application/json\r\ncontent-length: ${body.length}\r\n\r\n${body}`;
    const socket = net.connect(bridge.httpPort, '127.0.0.1');
    socket.on('error', () => {});
    socket.write(request + request);
    await sent(inputInjector, 1);
    await new Promise((resolve) => setTimeout(resolve, 100));
    socket.destroy();
    await post(bridge.httpPort, '/input/keys', { keys: 'z' });
    expect(inputInjector.calls).toEqual(['tap a', 'tap z']);
  });

  it('sends every request of a client that keeps its connection', async () => {
    const { bridge, inputInjector, lines } = await observed();
    for (let i = 0; i < 12; i++) {
      expect((await post(bridge.httpPort, '/input/keys', { keys: 'a' })).status).toBe(200);
    }
    expect(inputInjector.calls).toHaveLength(12);
    expect(lines.some((line) => line.includes('hung up'))).toBe(false);
  });

  it('stops a sequence on shutdown and answers 503', async () => {
    const { bridge, inputInjector } = await observed();
    const response = post(bridge.httpPort, '/input/keys', {
      keys: ['a', 'b'],
      delayMs: 10_000,
    });
    await sent(inputInjector, 1);
    await bridge.stop();
    const answer = await response;
    expect(answer.status).toBe(503);
    expect(await answer.json()).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
    expect(inputInjector.calls).toEqual(['tap a']);
  });
});
