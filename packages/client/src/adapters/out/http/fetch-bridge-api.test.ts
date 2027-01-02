import { getEventListeners } from 'node:events';
import type { SessionDto, SpeechEntryDto, StatusDto } from '@screenreader-speech-capture/shared';
import { API_VERSION_HEADER } from '@screenreader-speech-capture/shared';
import { API_LIMITS } from '@screenreader-speech-capture/shared/rules';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  BridgeHttpError,
  BridgeUnreachableError,
  IncompatibleBridgeError,
  ClientConfigError,
  FocusError,
} from '../../../domain/errors.js';
import { NativeInputService } from '../../../application/services/native-input-service.js';
import { SystemClock } from '../clock/system-clock.js';
import { BridgeTransport } from './bridge-transport.js';
import { FetchBridgeApi } from './fetch-bridge-api.js';
import {
  STREAM_IDLE_MS,
  streamSpeech,
  type ConnectionOptions,
  type StreamEvent,
} from './speech-stream.js';
import { SpeechCursor } from '../../../domain/speech-cursor.js';
import { ManualClock, readAll } from '../../../../test/fakes.js';
import type { Clock } from '../../../application/ports/out/clock.js';
import { REQUEST_TIMEOUT_MS } from './bridge-transport.js';

interface Call {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: unknown;
}

/** A fake `fetch` that records each call and answers with `respond`. */
function fakeFetch(respond: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call: Call = {
      url: input instanceof Request ? input.url : input.toString(),
      method: init?.method,
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return respond(call);
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const api = (fetch: typeof globalThis.fetch, baseUrl = () => Promise.resolve('http://vm:5151')) =>
  new FetchBridgeApi({ baseUrl, fetch, clock: new SystemClock() });

/** One connection to the live feed. */
const connect = (
  fetch: typeof globalThis.fetch,
  options: ConnectionOptions,
  clock: Clock = new SystemClock(),
) =>
  streamSpeech(
    new BridgeTransport({ baseUrl: () => Promise.resolve('http://vm:5151'), fetch }),
    clock,
    options,
  );

const entryDto: SpeechEntryDto = {
  seq: 1,
  kind: 'speech',
  text: 'OK button',
  receivedAt: '2026-11-12T09:00:00.000Z',
  source: 'tcp',
  voice: null,
  connectionId: 1,
  sessionId: null,
  level: 'info',
};
const sessionDto: SessionDto = {
  id: 2,
  name: 'login',
  run: null,
  client: null,
  startedAt: '2026-11-12T09:00:00.000Z',
  endedAt: null,
  startSeq: 0,
  firstSeq: null,
  lastSeq: null,
  entries: 0,
  errorMarkers: 0,
};
const statusDto = (apiVersion = '1.4'): StatusDto => ({
  bridge: {
    version: '1.0.0',
    apiVersion,
    state: 'ready',
    startedAt: '2026-11-12T09:00:00.000Z',
  },
  tcp: {
    listening: true,
    host: '127.0.0.1',
    port: 4449,
    encoding: 'windows-1252',
    connections: [{ id: 1, voice: null, connectedAt: '2026-11-12T09:00:00.000Z' }],
    lastSpeechAt: null,
  },
  buffer: { size: 0, maxEntries: 10, firstSeq: null, lastSeq: null },
  playwright: {
    state: 'stopped',
    version: '1.0.0',
    port: 3000,
    restarts: 0,
    exitCode: null,
    lastError: null,
  },
  session: { current: sessionDto, count: 1 },
  input: {
    native: { available: true, backend: 'robotjs', reason: null },
    focus: { available: true, backend: 'koffi', reason: null },
  },
});

describe('FetchBridgeApi requests', () => {
  it('reads speech page by page under /api/v1, each after the last entry of the one before', async () => {
    const pages = [
      { entries: [entryDto], truncated: true, hasMore: true },
      { entries: [{ ...entryDto, seq: 6 }], truncated: false, hasMore: false },
    ];
    const { fetch, calls } = fakeFetch(() => json(pages[calls.length - 1]));
    const batches = [];
    for await (const batch of api(fetch).readSpeech({
      since: 3,
      batchSize: 10,
      session: 'current',
    })) {
      batches.push(batch);
    }
    expect(calls.map(({ url, method }) => ({ url, method }))).toEqual([
      { url: 'http://vm:5151/api/v1/speech?since=3&limit=10&session=current', method: 'GET' },
      {
        url: `http://vm:5151/api/v1/speech?since=${entryDto.seq}&limit=10&session=current`,
        method: 'GET',
      },
    ]);
    expect(batches).toEqual([
      { entries: [entryDto], truncated: true },
      { entries: [{ ...entryDto, seq: 6 }], truncated: false },
    ]);
  });

  it('reads no further page once the caller has enough, and asks for at most the API maximum', async () => {
    const { fetch, calls } = fakeFetch(() =>
      json({ entries: [entryDto], truncated: false, hasMore: true }),
    );
    for await (const batch of api(fetch).readSpeech({ since: 0, batchSize: 1e9 })) {
      expect(batch.entries).toEqual([entryDto]);
      break;
    }
    expect(calls.map(({ url }) => url)).toEqual([
      `http://vm:5151/api/v1/speech?since=0&limit=${API_LIMITS.list.max}`,
    ]);
  });

  it('sends JSON bodies with a content type', async () => {
    const { fetch, calls } = fakeFetch(({ url }) =>
      url.endsWith('/markers')
        ? json({ ...entryDto, kind: 'marker' }, 201)
        : json({ ...sessionDto, replaced: null }, 201),
    );
    const bridge = api(fetch);
    expect((await bridge.mark('step 1', 'info')).kind).toBe('marker');
    await bridge.mark('Test failed', 'error');
    await bridge.startSession({ name: 'login', run: undefined });
    await bridge.startSession({ name: 'login', run: 'nightly' });
    expect(
      calls.map(({ method, body, headers }) => [method, body, headers['content-type']]),
    ).toEqual([
      ['POST', { label: 'step 1' }, 'application/json'],
      ['POST', { label: 'Test failed', level: 'error' }, 'application/json'],
      ['POST', { name: 'login' }, 'application/json'],
      ['POST', { name: 'login', run: 'nightly' }, 'application/json'],
    ]);
  });

  it('names the client on every request and maps the replaced session', async () => {
    const other = { ...sessionDto, id: 1, client: 'other pid 7' };
    const { fetch, calls } = fakeFetch(({ method }) =>
      method === 'POST'
        ? json({ ...sessionDto, client: 'me pid 1', replaced: other }, 201)
        : json({ sessions: [], currentId: null, outsideEntries: 0 }),
    );
    const bridge = new FetchBridgeApi({
      clock: new SystemClock(),
      baseUrl: () => Promise.resolve('http://vm:5151'),
      fetch,
      clientName: 'me pid 1',
    });
    expect(await bridge.startSession({ name: 'login' })).toEqual({
      ...sessionDto,
      client: 'me pid 1',
      replaced: other,
    });
    await bridge.listSessions();
    expect(calls.map(({ headers }) => headers['x-sr-speech-client'])).toEqual([
      'me pid 1',
      'me pid 1',
    ]);
  });

  it('maps clear, end session and the session list', async () => {
    const { fetch, calls } = fakeFetch(({ method }) =>
      method === 'GET'
        ? json({ sessions: [sessionDto], currentId: 2, outsideEntries: 0 })
        : new Response(null, { status: 204 }),
    );
    const bridge = api(fetch);
    await bridge.clear();
    await bridge.endSession();
    expect(await bridge.listSessions()).toEqual({ sessions: [sessionDto], currentId: 2 });
    expect(calls.map((c) => `${c.method} ${c.url}`)).toEqual([
      'DELETE http://vm:5151/api/v1/speech',
      'POST http://vm:5151/api/v1/sessions/end',
      'GET http://vm:5151/api/v1/sessions',
    ]);
  });

  const sessionBridge = (answer: (call: Call) => Response) => fakeFetch(answer);
  const made = (calls: Call[]) =>
    calls.map((c) => `${c.method} ${c.url.replace('http://vm:5151/api/v1', '')}`);
  const error = (status: number, code: string, message: string) =>
    json({ error: { code, message, details: { field: 'session' } } }, status);

  it.each<[string, () => Response, boolean]>([
    ['ended', () => json({ ended: sessionDto }), true],
    ['no longer current', () => json({ ended: null }), false],
    ['unknown to a restarted bridge', () => error(404, 'NOT_FOUND', 'No such session'), false],
  ])('ends a session by id: %s', async (_name, answer, ended) => {
    const { fetch, calls } = sessionBridge(answer);
    expect(await api(fetch).endSession(7)).toBe(ended);
    expect(made(calls)).toEqual(['POST /sessions/end?session=7']);
  });

  it('passes on other errors of an end by id', async () => {
    const { fetch } = sessionBridge(() =>
      error(400, 'INVALID_REQUEST', 'session: must be a session id'),
    );
    await expect(api(fetch).endSession(7)).rejects.toMatchObject({
      status: 400,
      reason: 'session: must be a session id',
    });
  });

  it.each([
    ['a bridge without the endpoint', 'NOT_FOUND', { endpoint: 'POST /api/v1/sessions/end' }],
    ["a proxy's 404", 'HTTP_ERROR', {}],
  ])('does not read %s as not ended', async (_name, code, details) => {
    const { fetch } = sessionBridge(() =>
      json({ error: { code, message: 'Not found', details } }, 404),
    );
    await expect(api(fetch).endSession(7)).rejects.toMatchObject({ code, kind: 'not-found' });
  });

  it('checks the answer of an end by id', async () => {
    const { fetch } = sessionBridge(() => json({ ended: 'yes' }));
    await expect(api(fetch).endSession(7)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('posts native clicks and key presses', async () => {
    const { fetch, calls } = fakeFetch(() => json({}));
    const bridge = api(fetch);
    await bridge.click({ x: 640, y: 12 });
    await bridge.click({ x: -5, y: 3, button: 'right' });
    await bridge.pressKeys({ keys: 'Insert+T' });
    await bridge.pressKeys({ keys: ['h', 'h'], delayMs: 20 });
    expect(calls.map(({ method, url, body }) => [method, url, body])).toEqual([
      ['POST', 'http://vm:5151/api/v1/input/click', { x: 640, y: 12 }],
      ['POST', 'http://vm:5151/api/v1/input/click', { x: -5, y: 3, button: 'right' }],
      ['POST', 'http://vm:5151/api/v1/input/keys', { keys: 'Insert+T' }],
      ['POST', 'http://vm:5151/api/v1/input/keys', { keys: ['h', 'h'], delayMs: 20 }],
    ]);
  });

  it('sends expectedTarget and mark: false as they are, without asking for the version', async () => {
    const { fetch, calls } = fakeFetch(() => json({}));
    const bridge = api(fetch);
    await bridge
      .pressKeys({ keys: 'a', expectedTarget: 'playwright', mark: false })
      .catch(() => undefined);
    await bridge.click({ x: 1, y: 2, mark: false }).catch(() => undefined);
    await bridge
      .captureKeys({ keys: 'a', expectedTarget: 'playwright', capture: {} })
      .catch(() => undefined);
    expect(calls.map(({ method, url, body }) => [method, url, body])).toEqual([
      [
        'POST',
        'http://vm:5151/api/v1/input/keys',
        { keys: 'a', expectedTarget: 'playwright', mark: false },
      ],
      ['POST', 'http://vm:5151/api/v1/input/click', { x: 1, y: 2, mark: false }],
      [
        'POST',
        'http://vm:5151/api/v1/input/keys',
        { keys: 'a', expectedTarget: 'playwright', capture: {} },
      ],
    ]);
  });

  const front = { title: 'Shop - Chromium', pid: 9 };

  it.each<[string, () => Response, unknown]>([
    ['a window', () => json({ window: front }), { window: front }],
    ['no window in front', () => json({ window: null }), { window: null }],
    ['a bridge that cannot tell', () => json({}), {}],
  ])('reads the answer to input: %s', async (_name, answer, result) => {
    const bridge = api(fakeFetch(answer).fetch);
    await expect(bridge.click({ x: 1, y: 2 })).resolves.toStrictEqual(result);
    await expect(bridge.pressKeys({ keys: 'a' })).resolves.toStrictEqual(result);
  });

  it('rejects an answer to input that does not match the contract', async () => {
    const { fetch } = fakeFetch(() => json({ window: { title: 'x' } }));
    await expect(api(fetch).pressKeys({ keys: 'h' })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('maps the window of a capture', async () => {
    const { fetch } = fakeFetch(() =>
      json({
        status: 'no-speech',
        startSeq: 1,
        entries: [],
        omitted: 0,
        truncated: false,
        window: front,
      }),
    );
    await expect(api(fetch).captureKeys({ keys: 'h', capture: {} })).resolves.toMatchObject({
      window: front,
    });
  });

  it('looks up the newest marker with a label', async () => {
    const marker = { ...entryDto, kind: 'marker' as const, text: 'step 2' };
    const { fetch, calls } = fakeFetch((call) =>
      json({ marker: call.url.includes('session') ? null : marker }),
    );
    const bridge = api(fetch);
    expect(await bridge.latestMarker('step 2')).toEqual(marker);
    expect(await bridge.latestMarker('a&b', 'current')).toBeNull();
    expect(calls.map((c) => c.url)).toEqual([
      'http://vm:5151/api/v1/markers/latest?label=step+2',
      'http://vm:5151/api/v1/markers/latest?label=a%26b&session=current',
    ]);
  });

  it('posts a capture and maps its answer', async () => {
    const answer = {
      status: 'silent',
      startSeq: 41,
      entries: [entryDto],
      omitted: 0,
      truncated: false,
    };
    const { fetch, calls } = fakeFetch(() => json(answer));
    const bridge = api(fetch);
    expect(
      await bridge.captureKeys({ keys: 'h', capture: { quietForMs: 200, settleMs: undefined } }),
    ).toEqual(answer);
    await bridge.captureClick({ x: 1, y: 2, button: 'right', capture: {} });
    expect(calls.map(({ method, url, body }) => [method, url, body])).toEqual([
      ['POST', 'http://vm:5151/api/v1/input/keys', { keys: 'h', capture: { quietForMs: 200 } }],
      ['POST', 'http://vm:5151/api/v1/input/click', { x: 1, y: 2, button: 'right', capture: {} }],
    ]);
  });

  it('rejects a capture answer that does not match the contract', async () => {
    const { fetch } = fakeFetch(() => json({ status: 'maybe', startSeq: 1, entries: [] }));
    await expect(api(fetch).captureKeys({ keys: 'h', capture: {} })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('maps the status', async () => {
    const { fetch } = fakeFetch(() => json(statusDto()));
    const status = await api(fetch).status();
    expect(status.bridge).toEqual({
      version: '1.0.0',
      apiVersion: '1.4',
      state: 'ready',
      startedAt: '2026-11-12T09:00:00.000Z',
    });
    expect(status.session.current).toEqual(sessionDto);
    expect(status.tcp.connections).toEqual([
      { id: 1, voice: null, connectedAt: '2026-11-12T09:00:00.000Z' },
    ]);
  });

  it('maps when speech last arrived and why a service failed', async () => {
    const dto = statusDto();
    dto.tcp.lastSpeechAt = null;
    dto.playwright.lastError = 'exited with code 1';
    const { fetch } = fakeFetch(() => json(dto));
    const status = await api(fetch).status();
    expect(status.tcp.lastSpeechAt).toBeNull();
    expect(status.playwright.lastError).toBe('exited with code 1');
  });

  it('checks the version header of every answer before its body, errors included', async () => {
    const v2 = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json', [API_VERSION_HEADER]: '2.0' },
      });
    await expect(api(fakeFetch(() => v2({ other: true })).fetch).status()).rejects.toBeInstanceOf(
      IncompatibleBridgeError,
    );
    await expect(
      api(fakeFetch(() => v2({ error: { code: 'NOT_FOUND' } }, 404)).fetch).clear(),
    ).rejects.toBeInstanceOf(IncompatibleBridgeError);
    const v1 = new Response(JSON.stringify(statusDto('1.0')), {
      headers: { 'content-type': 'application/json', [API_VERSION_HEADER]: '1.9' },
    });
    expect((await api(fakeFetch(() => v1).fetch).status()).bridge.apiVersion).toBe('1.0');
  });

  it('cancels the bodies it does not read, so the connection is free again', async () => {
    const answers: Response[] = [];
    const { fetch } = fakeFetch(() => {
      answers.push(json({ ended: null }));
      return answers.at(-1)!;
    });
    const bridge = api(fetch);
    await bridge.clear();
    await bridge.endSession();
    await bridge.deleteSession(3);
    expect(answers.map((answer) => answer.bodyUsed)).toEqual([true, true, true]);

    const v2 = json({});
    v2.headers.set(API_VERSION_HEADER, '2.0');
    await expect(api(fakeFetch(() => v2).fetch).status()).rejects.toBeInstanceOf(
      IncompatibleBridgeError,
    );
    expect(v2.bodyUsed).toBe(true);
  });

  it('accepts an answer without the version header (a proxy may drop it)', async () => {
    const { fetch } = fakeFetch(() => json(statusDto('1.0')));
    await expect(api(fetch).status()).resolves.toBeTruthy();
  });

  it.each([true, false])(
    'guards keys where the bridge reads the windows: %s',
    async (available) => {
      const dto = statusDto();
      dto.input.focus = { ...dto.input.focus, available };
      const { fetch } = fakeFetch(() => json(dto));
      expect((await api(fetch).status()).input.guardKeys).toBe(available);
    },
  );

  it('accepts a bridge with an older minor API version', async () => {
    const { fetch } = fakeFetch(() => json(statusDto('1.0')));
    expect((await api(fetch).status()).bridge.apiVersion).toBe('1.0');
  });

  it.each(['text/html', 'text/event-streaming', null])(
    'ends the live feed without retrying for content type %s',
    async (contentType) => {
      const cancel = vi.fn();
      const { fetch, calls } = fakeFetch(() => {
        const body = new ReadableStream<Uint8Array>({
          start: (controller) =>
            controller.enqueue(new TextEncoder().encode('event: clear\ndata: {}\n\n')),
          cancel,
        });
        return new Response(body, {
          headers: contentType === null ? {} : { 'content-type': contentType },
        });
      });
      const onRetry = vi.fn();
      const feed = api(fetch).speechFeed({
        after: 0,
        signal: new AbortController().signal,
        onRetry,
      });
      await expect(feed.next()).rejects.toMatchObject({
        code: 'INVALID_RESPONSE',
        kind: 'invalid-response',
        status: 200,
        reason: contentType
          ? `The bridge answered GET /speech/stream with ${contentType} instead of text/event-stream`
          : 'The bridge answered GET /speech/stream without a Content-Type header',
      });
      expect(cancel).toHaveBeenCalledOnce();
      expect(calls).toHaveLength(1);
      expect(onRetry).not.toHaveBeenCalled();
    },
  );

  it.each([204, 205])('rejects an event stream header without a body (HTTP %i)', async (status) => {
    const { fetch } = fakeFetch(
      () => new Response(null, { status, headers: { 'content-type': 'text/event-stream' } }),
    );
    const feed = connect(fetch, { lastEventId: null, signal: new AbortController().signal });
    await expect(feed.next()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      status,
      reason: 'The bridge answered GET /speech/stream without a body',
    });
  });

  it('accepts an event stream with a charset and mixed case', async () => {
    const { fetch } = fakeFetch(
      () =>
        new Response('event: clear\ndata: {}\n\n', {
          headers: { 'content-type': 'Text/Event-Stream ; charset=utf-8' },
        }),
    );
    const feed = connect(fetch, { lastEventId: null, signal: new AbortController().signal });
    await expect(feed.next()).resolves.toMatchObject({ value: { type: 'clear' } });
    await expect(feed.next()).resolves.toMatchObject({ done: true });
  });

  it('ends the live feed at once on a bridge of another major version', async () => {
    const { fetch, calls } = fakeFetch(
      () => new Response('', { headers: { 'x-sr-speech-api-version': '2.0' } }),
    );
    const feed = api(fetch).speechFeed({ after: 0, signal: new AbortController().signal });
    await expect(feed.next()).rejects.toBeInstanceOf(IncompatibleBridgeError);
    expect(calls).toHaveLength(1);
  });

  it('ends the live feed at once on a bridge URL that is no URL', async () => {
    const { fetch, calls } = fakeFetch(() => new Response(null, { status: 204 }));
    const invalid = new ClientConfigError('The bridge URL is not a URL');
    let asked = 0;
    const once = () =>
      asked++ === 0 ? Promise.reject(invalid) : Promise.resolve('http://vm:5151');
    const feed = api(fetch, once).speechFeed({
      after: 0,
      signal: new AbortController().signal,
    });
    await expect(feed.next()).rejects.toBe(invalid);
    expect(calls).toHaveLength(0);
  });

  it('stops after one retry when a working feed drops and the reconnect returns HTML', async () => {
    const clock = new ManualClock();
    const { fetch, calls } = fakeFetch(({ headers }) => {
      if (headers['last-event-id'] === '0') {
        return new Response(`id: 1\nevent: entry\ndata: ${JSON.stringify(entryDto)}\n\n`, {
          headers: { 'content-type': 'text/event-stream' },
        });
      }
      return new Response('<html>', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    });
    const bridge = new FetchBridgeApi({
      baseUrl: () => Promise.resolve('http://vm:5151'),
      fetch,
      clock,
    });
    const onRetry = vi.fn();
    const feed = bridge.speechFeed({ after: 0, signal: new AbortController().signal, onRetry });
    expect((await feed.next()).value).toMatchObject({ type: 'entry', entry: { seq: 1 } });

    const next = track(feed.next());
    await clock.advance(5_000);
    expect(next.error).toMatchObject({ code: 'INVALID_RESPONSE', status: 200 });
    expect(onRetry).toHaveBeenCalledOnce();
    expect(calls.map((call) => call.headers['last-event-id'])).toEqual(['0', '1']);
    expect(clock.pending).toBe(0);
  });

  it('reconnects with Last-Event-ID when the live feed goes silent', async () => {
    const clock = new ManualClock();
    const { fetch, lastEventIds, push } = openFeed();
    const bridge = new FetchBridgeApi({
      baseUrl: () => Promise.resolve('http://vm:5151'),
      fetch,
      clock,
    });
    const controller = new AbortController();
    const feed = bridge.speechFeed({ after: 0, signal: controller.signal });
    const first = feed.next();
    await clock.advance(0);
    push(`id: 5\nevent: entry\ndata: ${JSON.stringify({ ...entryDto, seq: 5 })}\n\n`);
    expect((await first).value).toMatchObject({ type: 'entry', entry: { seq: 5 } });
    const second = feed.next();
    // Silence, then the first reconnect delay.
    await clock.advance(STREAM_IDLE_MS + 5_000);
    expect(lastEventIds).toEqual(['0', '5']);
    controller.abort();
    await second;
  });

  it('resolves the base URL once, and again after it failed', async () => {
    const { fetch } = fakeFetch(() => new Response(null, { status: 204 }));
    let calls = 0;
    const bridge = api(fetch, () =>
      ++calls === 1 ? Promise.reject(new Error('bad config')) : Promise.resolve('http://vm:1'),
    );
    await expect(bridge.clear()).rejects.toThrow('bad config');
    await bridge.clear();
    await bridge.clear();
    expect(calls).toBe(2);
  });
});

describe('FetchBridgeApi errors', () => {
  it('turns the bridge error body into a BridgeHttpError', async () => {
    const { fetch } = fakeFetch(() =>
      json(
        {
          error: {
            code: 'NOT_FOUND',
            message: 'Session 9 does not exist',
            details: { session: 9 },
          },
        },
        404,
      ),
    );
    const error = await readAll(api(fetch).readSpeech({ since: 0 })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeHttpError);
    expect(error).toMatchObject({
      status: 404,
      code: 'NOT_FOUND',
      details: { session: 9 },
      message: 'Session 9 does not exist (HTTP 404, NOT_FOUND)',
    });
  });

  it('passes on an error code this client does not know yet', async () => {
    const { fetch } = fakeFetch(() =>
      json({ error: { code: 'INPUT_DISABLED', message: 'Native input is off' } }, 409),
    );
    await expect(api(fetch).clear()).rejects.toMatchObject({ status: 409, code: 'INPUT_DISABLED' });
  });

  it('rejects an answer that does not match the contract, naming the field', async () => {
    const { fetch } = fakeFetch(() =>
      json({ entries: [{ ...entryDto, seq: 'x' }], truncated: false, hasMore: false }),
    );
    const error = await readAll(api(fetch).readSpeech({ since: 0 })).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeHttpError);
    expect(error).toMatchObject({ status: 200, code: 'INVALID_RESPONSE' });
    expect((error as Error).message).toMatch(
      /^The bridge answered GET \/speech with an unexpected body: entries\.0\.seq: /,
    );
  });

  it('accepts and drops fields a newer bridge adds', async () => {
    const { fetch } = fakeFetch(() =>
      json({
        entries: [{ ...entryDto, mood: 'happy' }],
        truncated: false,
        hasMore: false,
        next: 1,
      }),
    );
    const page = await readAll(api(fetch).readSpeech({ since: 0 }));
    expect(page.entries).toEqual([entryDto]);
  });

  it('fills in the level and the error markers an older bridge leaves out', async () => {
    const oldEntry: Partial<SpeechEntryDto> = { ...entryDto };
    delete oldEntry.level;
    const oldSession: Partial<SessionDto> = { ...sessionDto };
    delete oldSession.errorMarkers;
    const { fetch } = fakeFetch(({ url }) =>
      url.includes('/sessions')
        ? json({ sessions: [oldSession], currentId: 2, outsideEntries: 0 })
        : json({ entries: [oldEntry], truncated: false, hasMore: false }),
    );
    const bridge = api(fetch);
    expect((await readAll(bridge.readSpeech({ since: 0 }))).entries).toEqual([entryDto]);
    expect((await bridge.listSessions()).sessions).toEqual([sessionDto]);
  });

  it('keeps an error that is not the bridge format as HTTP_ERROR', async () => {
    const { fetch } = fakeFetch(
      () => new Response('<html>bad gateway</html>', { status: 502, statusText: 'Bad Gateway' }),
    );
    await expect(api(fetch).clear()).rejects.toMatchObject({
      status: 502,
      code: 'HTTP_ERROR',
      message: 'Bad Gateway (HTTP 502, HTTP_ERROR)',
    });
  });

  it.each([
    ['status', (bridge: FetchBridgeApi) => bridge.status()],
    ['readSpeech', (bridge: FetchBridgeApi) => readAll(bridge.readSpeech({ since: 0 }))],
  ])('rejects a %s answer that is not JSON as INVALID_RESPONSE', async (_name, read) => {
    const { fetch } = fakeFetch(() => new Response('<html>sign in</html>'));
    await expect(read(api(fetch))).rejects.toMatchObject({
      name: 'BridgeHttpError',
      status: 200,
      code: 'INVALID_RESPONSE',
    });
  });

  it.each([
    ['status', (bridge: FetchBridgeApi) => bridge.status()],
    ['readSpeech', (bridge: FetchBridgeApi) => readAll(bridge.readSpeech({ since: 0 }))],
  ])('reports a %s answer cut off mid-body as unreachable', async (_name, read) => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"entries":'));
        controller.error(new TypeError('terminated'));
      },
    });
    const { fetch } = fakeFetch(() => new Response(body));
    await expect(read(api(fetch))).rejects.toThrow(BridgeUnreachableError);
  });

  it('wraps a failed connection as BridgeUnreachableError with the URL and cause', async () => {
    const cause = Object.assign(new TypeError('fetch failed'), {
      cause: { code: 'ECONNREFUSED' },
    });
    const { fetch } = fakeFetch(() => Promise.reject(cause));
    const error = await api(fetch)
      .clear()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeUnreachableError);
    expect((error as Error).message).toBe(
      'The bridge at http://vm:5151 is not reachable (ECONNREFUSED)',
    );
  });
});

describe('FetchBridgeApi cancelled calls', () => {
  const reason = new Error('the caller gave up');

  /** Rejects with the request's own reason once its signal aborts, like `fetch`. */
  const aborted = (signal: AbortSignal) =>
    new Promise<never>((_, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason as Error)),
    );

  it('sends nothing for a signal that has aborted', async () => {
    const { fetch, calls } = fakeFetch(() => json(statusDto()));
    const call = { signal: AbortSignal.abort(reason) };
    await expect(api(fetch).status(call)).rejects.toBe(reason);
    await expect(api(fetch).pressKeys({ keys: 'h' }, call)).rejects.toBe(reason);
    expect(calls).toEqual([]);
  });

  it('ends a request in flight and rejects with the reason, also for input', async () => {
    const signals: AbortSignal[] = [];
    const fetch = ((_url: string, init: RequestInit) => {
      signals.push(init.signal!);
      return aborted(init.signal!);
    }) as typeof globalThis.fetch;
    const controller = new AbortController();
    const calls = [
      api(fetch).status({ signal: controller.signal }),
      api(fetch).captureKeys({ keys: 'h', capture: {} }, { signal: controller.signal }),
    ];
    await vi.waitFor(() => expect(signals).toHaveLength(2));
    controller.abort(reason);
    for (const call of calls) await expect(call).rejects.toBe(reason);
    expect(signals.map((s) => s.aborted)).toEqual([true, true]);
  });

  it.each([200, 500])('rejects with the reason while a %i body arrives', async (status) => {
    let arriving = false;
    const fetch = ((_url: string, init: RequestInit) => {
      const body = new ReadableStream({
        pull: () => {
          arriving = true;
          return aborted(init.signal!);
        },
      });
      return Promise.resolve(new Response(body, { status }));
    }) as typeof globalThis.fetch;
    const controller = new AbortController();
    const call = api(fetch).status({ signal: controller.signal });
    await vi.waitFor(() => expect(arriving).toBe(true));
    controller.abort(reason);
    await expect(call).rejects.toBe(reason);
  });

  it("leaves nothing on the caller's signal after a call", async () => {
    const { signal } = new AbortController();
    const ok = fakeFetch(() => json(statusDto()));
    await api(ok.fetch).status({ signal });
    const failing = fakeFetch(() => json({}, 500));
    await expect(api(failing.fetch).status({ signal })).rejects.toThrow(BridgeHttpError);
    expect(getEventListeners(signal, 'abort')).toEqual([]);
  });

  it('still reports a request that takes too long as unreachable', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort());
    onTestFinished(() => timeout.mockRestore());
    const fetch = ((_url: string, init: RequestInit) =>
      Promise.reject(init.signal!.reason as Error)) as typeof globalThis.fetch;
    const { signal } = new AbortController();
    await expect(api(fetch).status({ signal })).rejects.toThrow(BridgeUnreachableError);
  });
});

describe('FetchBridgeApi input requests', () => {
  const sent = () => json({});
  const captured = () =>
    json({ status: 'silent', startSeq: 0, entries: [], omitted: 0, truncated: false });
  const keys = (count: number) => Array.from({ length: count }, () => 'h');

  /** 10 s for the request, 15 s for input that waits behind other requests. */
  const BASE = 25_000;
  /** What each chord may take, on top of the pauses. */
  const CHORD = 500;

  it.each<[string, (bridge: FetchBridgeApi) => Promise<unknown>, () => Response, number]>([
    ['a click', (b) => b.click({ x: 1, y: 2 }), sent, BASE],
    ['one chord', (b) => b.pressKeys({ keys: 'Insert+T', delayMs: 9000 }), sent, BASE + CHORD],
    [
      'a sequence',
      (b) => b.pressKeys({ keys: keys(12), delayMs: 1000 }),
      sent,
      BASE + 12 * CHORD + 11_000,
    ],
    ['the default delay', (b) => b.pressKeys({ keys: keys(3) }), sent, BASE + 3 * CHORD + 100],
    [
      'the longest sequence',
      (b) => b.pressKeys({ keys: keys(100), delayMs: 10_000 }),
      sent,
      BASE + 100 * CHORD + 990_000,
    ],
    // The bridge refuses these: the timeout must not fail first.
    [
      'a negative delay',
      (b) => b.pressKeys({ keys: keys(3), delayMs: -5 }),
      sent,
      BASE + 3 * CHORD,
    ],
    [
      'a fraction of a delay',
      (b) => b.pressKeys({ keys: keys(3), delayMs: 1.5 }),
      sent,
      BASE + 3 * CHORD + 4,
    ],
    [
      'too many chords',
      (b) => b.pressKeys({ keys: keys(500), delayMs: 10 }),
      sent,
      BASE + 100 * CHORD + 990,
    ],
    [
      'a capture of a click',
      (b) => b.captureClick({ x: 1, y: 2, capture: {} }),
      captured,
      BASE + 10_000,
    ],
    // The bridge may settle for as long as the capture may take.
    [
      'a capture that settles',
      (b) => b.captureClick({ x: 1, y: 2, capture: { settleMs: 500, timeoutMs: 20_000 } }),
      captured,
      BASE + 40_000,
    ],
    [
      'a capture of a sequence',
      (b) => b.captureKeys({ keys: keys(3), delayMs: 1000, capture: { timeoutMs: 5000 } }),
      captured,
      BASE + 3 * CHORD + 7000,
    ],
    [
      'a focus',
      (b) => b.focusWindow({ target: 'playwright' }),
      () => json({ title: 'x', pid: 1 }),
      BASE + 2000,
    ],
  ])('gives %s the time it can take', async (_name, request, answer, expected) => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    onTestFinished(() => timeout.mockRestore());
    const { fetch } = fakeFetch(answer);
    await request(api(fetch));
    expect(timeout.mock.calls).toEqual([[expected]]);
  });

  /** What `fetch` rejects with: a `TypeError` whose cause says what happened. */
  const failed = (cause: unknown) => Object.assign(new TypeError('fetch failed'), { cause });
  const socket = (code: string, syscall?: string) =>
    Object.assign(new Error(code), { code, ...(syscall === undefined ? {} : { syscall }) });

  const inputs: [string, (bridge: FetchBridgeApi) => Promise<unknown>][] = [
    ['click', (b) => b.click({ x: 1, y: 2 })],
    ['pressKeys', (b) => b.pressKeys({ keys: 'a' })],
    ['captureClick', (b) => b.captureClick({ x: 1, y: 2, capture: {} })],
    ['captureKeys', (b) => b.captureKeys({ keys: 'a', capture: {} })],
  ];

  const failure = async (bridge: FetchBridgeApi, request: (typeof inputs)[number][1]) => {
    const error = await request(bridge).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeUnreachableError);
    return error as BridgeUnreachableError;
  };

  it.each(inputs)('%s without an answer may have sent the input', async (_name, request) => {
    const { fetch } = fakeFetch(() => Promise.reject(failed(socket('UND_ERR_SOCKET'))));
    const error = await failure(api(fetch), request);
    expect(error.inputMayHaveBeenSent).toBe(true);
    expect(error.message).toContain('The input may have been sent');
  });

  it.each([
    ['a timeout', new DOMException('The operation was aborted due to timeout', 'TimeoutError')],
    ['a reset connection', failed(socket('ECONNRESET', 'read'))],
    ['an unreachable host, mid-request', failed(socket('EHOSTUNREACH', 'read'))],
    ['an unknown failure', new TypeError('fetch failed')],
    [
      'one address of several that connected',
      failed(new AggregateError([socket('ECONNREFUSED', 'connect'), socket('ECONNRESET', 'read')])),
    ],
  ])('counts %s as maybe sent', async (_name, thrown) => {
    const { fetch } = fakeFetch(() => Promise.reject(thrown));
    const error = await failure(api(fetch), inputs[1]![1]);
    expect(error.inputMayHaveBeenSent).toBe(true);
  });

  it.each([
    ['a refused connection', socket('ECONNREFUSED', 'connect')],
    ['an unknown host', socket('ENOTFOUND', 'getaddrinfo')],
    ['a connect timeout', socket('UND_ERR_CONNECT_TIMEOUT')],
    ['a port fetch refuses', new Error('bad port')],
    [
      'refusals on every address',
      new AggregateError([socket('ECONNREFUSED', 'connect'), socket('ENETUNREACH', 'connect')]),
    ],
  ])('knows that nothing was sent after %s', async (_name, cause) => {
    const { fetch } = fakeFetch(() => Promise.reject(failed(cause)));
    const error = await failure(api(fetch), inputs[1]![1]);
    expect(error.inputMayHaveBeenSent).toBe(false);
    expect(error.message).toContain('is not reachable');
  });

  it('sends nothing for a body that is not JSON, and does not blame the bridge', async () => {
    const { fetch, calls } = fakeFetch(() => json({}));
    const x = 1n as unknown as number;
    await expect(api(fetch).click({ x, y: 2 })).rejects.toThrow(TypeError);
    expect(calls).toEqual([]);
  });

  it('may have sent the input when the answer is cut off', async () => {
    const body = new ReadableStream({
      start: (controller) => controller.error(new TypeError('terminated')),
    });
    const { fetch } = fakeFetch(() => new Response(body));
    const error = await failure(api(fetch), inputs[3]![1]);
    expect(error.inputMayHaveBeenSent).toBe(true);
  });

  it.each<[string, (bridge: FetchBridgeApi) => Promise<unknown>]>([
    ['a read', (b) => b.status()],
    ['a focus', (b) => b.focusWindow({ target: 'playwright' })],
  ])('says nothing about input for %s', async (_name, request) => {
    const { fetch } = fakeFetch(() => Promise.reject(failed(socket('UND_ERR_SOCKET'))));
    const error = await failure(api(fetch), request);
    expect(error.inputMayHaveBeenSent).toBe(false);
  });
});

describe('FetchBridgeApi with a bridge that cannot focus', () => {
  const unknownEndpoint = {
    error: { code: 'NOT_FOUND', message: 'Unknown endpoint POST /api/v1/input/focus' },
  };

  it('leaves what a proxy answers alone', async () => {
    const { fetch, calls } = fakeFetch(() => new Response('<html>', { status: 404 }));
    const error = await api(fetch)
      .focusWindow({ target: 'playwright' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeHttpError);
    expect((error as BridgeHttpError).code).toBe('HTTP_ERROR');
    expect(calls).toHaveLength(1);
  });

  it('lets the focus fall back to a click on a bridge that cannot focus', async () => {
    const { fetch } = fakeFetch(
      () => new Response(JSON.stringify(unknownEndpoint), { status: 404 }),
    );
    const input = new NativeInputService({
      api: api(fetch),
      cursor: new SpeechCursor(),
      random: () => 'abc',
    });
    // No geometry to click on: a FocusError shows that setFocus got as far as the click fallback.
    const page = { evaluate: () => Promise.resolve('Checkout') };
    await expect(input.setFocus(page)).rejects.toBeInstanceOf(FocusError);
  });
});

/** An SSE response that sends `frames`, then stays open until the request is aborted. */
function sse(frames: string[], signal: AbortSignal | null | undefined) {
  // Like real fetch: a request whose signal is already aborted fails at once.
  if (signal?.aborted) return Promise.reject(signal.reason as Error);
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) controller.enqueue(new TextEncoder().encode(frame));
      signal?.addEventListener('abort', () => controller.error(signal.reason));
    },
  });
  return Promise.resolve(new Response(body, { headers: { 'content-type': 'text/event-stream' } }));
}

/**
 * A live feed that stays open until the request's signal aborts; `push` sends a frame on the
 * newest connection. Records each request's `Last-Event-ID`.
 */
function openFeed() {
  const lastEventIds: (string | undefined)[] = [];
  let push: ((frame: string) => void) | undefined;
  const fetch = ((_url: string, init: RequestInit) => {
    lastEventIds.push((init.headers as Record<string, string>)['last-event-id']);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        push = (frame) => controller.enqueue(new TextEncoder().encode(frame));
        init.signal?.addEventListener('abort', () => controller.error(init.signal?.reason));
      },
    });
    return Promise.resolve(
      new Response(body, { headers: { 'content-type': 'text/event-stream' } }),
    );
  }) as unknown as typeof globalThis.fetch;
  return { fetch, lastEventIds, push: (frame: string) => push?.(frame) };
}

/** Whether `promise` has settled, and how. */
function track<T>(promise: Promise<T>) {
  const state: { settled: boolean; error?: unknown } = { settled: false };
  promise.then(
    () => (state.settled = true),
    (error: unknown) => Object.assign(state, { settled: true, error }),
  );
  return state;
}

describe('streamSpeech', () => {
  it('reports an invalid feed without waiting for a clone of the response to close', async () => {
    const clock = new ManualClock();
    const response = new Response(new ReadableStream<Uint8Array>(), {
      headers: { 'content-type': 'text/html' },
    });
    const copy = response.clone();
    onTestFinished(() => copy.body?.cancel());
    const { fetch } = fakeFetch(() => response);
    const stream = connect(
      fetch,
      { lastEventId: null, signal: new AbortController().signal },
      clock,
    );
    const next = track(stream.next());
    await clock.advance(0);
    expect(next.error).toMatchObject({ code: 'INVALID_RESPONSE' });
    expect(clock.pending).toBe(0);
  });

  it('ends a silent stream as unreachable, and each byte, a ping too, puts that off', async () => {
    const clock = new ManualClock();
    const { fetch, push } = openFeed();
    const stream = connect(
      fetch,
      { lastEventId: null, signal: new AbortController().signal },
      clock,
    );
    const next = track(stream.next());
    await clock.advance(STREAM_IDLE_MS - 15_000);
    push(': ping\n\n');
    await clock.advance(STREAM_IDLE_MS - 1);
    expect(next.settled).toBe(false);
    await clock.advance(1);
    expect(next.error).toBeInstanceOf(BridgeUnreachableError);
    expect(next.error).toMatchObject({
      cause: { message: `no data for ${STREAM_IDLE_MS} ms` },
    });
    expect(clock.pending).toBe(0);
  });

  it('ends a request the bridge does not answer as unreachable', async () => {
    const clock = new ManualClock();
    const fetch = ((_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) =>
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error)),
      )) as unknown as typeof globalThis.fetch;
    const stream = connect(
      fetch,
      { lastEventId: null, signal: new AbortController().signal },
      clock,
    );
    const next = track(stream.next());
    await clock.advance(REQUEST_TIMEOUT_MS - 1);
    expect(next.settled).toBe(false);
    await clock.advance(1);
    expect(next.error).toBeInstanceOf(BridgeUnreachableError);
  });

  it('stops its watchdog when the caller aborts', async () => {
    const clock = new ManualClock();
    const { fetch } = openFeed();
    const controller = new AbortController();
    const stream = connect(fetch, { lastEventId: null, signal: controller.signal }, clock);
    const next = stream.next();
    await clock.advance(0);
    expect(clock.pending).toBe(1);
    controller.abort();
    expect(await next).toEqual({ done: true, value: undefined });
    expect(clock.pending).toBe(0);
  });

  it('yields the known events, skips unknown ones, and sends Last-Event-ID', async () => {
    let request: RequestInit | undefined;
    const fetch = ((_url: string, init: RequestInit) => {
      request = init;
      return sse(
        [
          `id: 1\nevent: entry\ndata: ${JSON.stringify(entryDto)}\n\n`,
          `event: session\ndata: ${JSON.stringify(sessionDto)}\n\n`,
          'event: clear\ndata: {}\n\n',
          'event: future\ndata: {}\n\n',
          ': ping\n\n',
          'event: truncated\ndata: {}\n\n',
        ],
        init.signal,
      );
    }) as unknown as typeof globalThis.fetch;
    const controller = new AbortController();
    const events: StreamEvent[] = [];
    for await (const event of connect(fetch, {
      lastEventId: 7,
      signal: controller.signal,
    })) {
      events.push(event);
      if (event.type === 'truncated') controller.abort();
    }
    expect(events.map((e) => e.type)).toEqual(['entry', 'session', 'clear', 'truncated']);
    expect(events[0]).toEqual({ type: 'entry', entry: entryDto });
    expect(request?.headers).toMatchObject({
      accept: 'text/event-stream',
      'last-event-id': '7',
    });
  });

  it('reads the position from the event id, and does not take one without a valid id', async () => {
    const fetch = ((_url: string, init: RequestInit) =>
      sse(
        ['id: 41\nevent: position\ndata: {}\n\n', 'event: position\ndata: {}\n\n'],
        init.signal,
      )) as unknown as typeof globalThis.fetch;
    const events = connect(fetch, {
      lastEventId: null,
      signal: new AbortController().signal,
    });
    await expect(events.next()).resolves.toEqual({
      done: false,
      value: { type: 'position', seq: 41 },
    });
    await expect(events.next()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      message: expect.stringContaining('position event') as string,
    });
  });

  it('ends the feed with INVALID_RESPONSE for an event that does not match the contract', async () => {
    const fetch = ((_url: string, init: RequestInit) =>
      sse(
        [`id: 1\nevent: entry\ndata: ${JSON.stringify({ ...entryDto, kind: 'shout' })}\n\n`],
        init.signal,
      )) as unknown as typeof globalThis.fetch;
    const events = connect(fetch, {
      lastEventId: null,
      signal: new AbortController().signal,
    });
    await expect(events.next()).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
      message: expect.stringContaining("the live feed's entry event") as string,
    });
  });

  it('limits the stream to a session', async () => {
    let url: string | undefined;
    const fetch = ((u: string, init: RequestInit) => {
      url = u;
      return sse(['event: clear\ndata: {}\n\n'], init.signal);
    }) as unknown as typeof globalThis.fetch;
    const controller = new AbortController();
    const stream = connect(fetch, {
      lastEventId: null,
      session: 3,
      signal: controller.signal,
    });
    await stream.next();
    controller.abort();
    expect(url).toMatch(/\/api\/v1\/speech\/stream\?session=3$/);
  });

  it('ends quietly when the caller aborts', async () => {
    const fetch = ((_url: string, init: RequestInit) =>
      sse([], init.signal)) as unknown as typeof globalThis.fetch;
    const controller = new AbortController();
    const stream = connect(fetch, { lastEventId: null, signal: controller.signal });
    const next = stream.next();
    controller.abort();
    expect(await next).toEqual({ done: true, value: undefined });
  });

  it('reports a dropped stream as unreachable', async () => {
    const fetch = (() =>
      Promise.resolve(
        new Response(
          new ReadableStream({
            start: (c) => c.error(new Error('socket hang up')),
          }),
          { headers: { 'content-type': 'text/event-stream' } },
        ),
      )) as unknown as typeof globalThis.fetch;
    const stream = connect(fetch, {
      lastEventId: null,
      signal: new AbortController().signal,
    });
    await expect(stream.next()).rejects.toBeInstanceOf(BridgeUnreachableError);
  });

  it('passes an HTTP error on as it is', async () => {
    const { fetch } = fakeFetch(() => json({ error: { code: 'NOT_FOUND', message: 'nope' } }, 404));
    const stream = connect(fetch, {
      lastEventId: null,
      signal: new AbortController().signal,
    });
    await expect(stream.next()).rejects.toBeInstanceOf(BridgeHttpError);
  });
});
