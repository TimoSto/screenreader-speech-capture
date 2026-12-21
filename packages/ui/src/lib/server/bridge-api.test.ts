import { afterEach, describe, expect, it, vi, onTestFinished } from 'vitest';
import { UI_LOGGER_KEY } from '@screenreader-speech-capture/shared';
import { createBridgeApi } from './bridge-api.js';
import { configWith } from '../../test/config.js';
import { sessionWith } from '../../test/session.js';
import { statusWith } from '../../test/status.js';

const status = statusWith();

function fakeFetch(respond: (url: string) => Response | Promise<Response>): typeof fetch {
  return (input) => Promise.resolve(respond(input instanceof Request ? input.url : String(input)));
}

const urlOf = (input: Parameters<typeof fetch>[0]): string =>
  input instanceof Request ? input.url : input instanceof URL ? input.href : input;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('createBridgeApi in the log', () => {
  const global = globalThis as Record<symbol, unknown>;

  /** Each test fails on another endpoint: the same warning is not repeated within a minute. */
  function capture(): string[] {
    const lines: string[] = [];
    global[UI_LOGGER_KEY] = { error: vi.fn(), warn: (line: string) => lines.push(line) };
    return lines;
  }
  afterEach(() => {
    delete global[UI_LOGGER_KEY];
  });

  it('names the field of an unexpected answer, never its value', async () => {
    const lines = capture();
    const answer = { entries: 'secret speech', hasMore: false };
    const api = createBridgeApi(
      'http://bridge',
      fakeFetch(() => json(answer)),
    );
    await expect(api.speech(7, { since: '0', limit: null })).rejects.toMatchObject({ status: 502 });
    expect(lines).toEqual(['GET /speech: unexpected answer at entries']);
  });

  it('says why the bridge is not reachable', async () => {
    const lines = capture();
    const api = createBridgeApi('http://bridge', () => Promise.reject(new Error('ECONNREFUSED')));
    await expect(api.config('saved')).rejects.toMatchObject({ status: 502 });
    expect(lines).toEqual(['GET /config: not reachable: ECONNREFUSED']);
  });

  it('is silent when the browser gave up', async () => {
    const lines = capture();
    const request = new AbortController();
    request.abort();
    const api = createBridgeApi('http://bridge', () => Promise.reject(new Error('aborted')));
    const capturing = api.captureKeys(
      'Insert+T',
      { firstWithinMs: 1, quietForMs: 1, timeoutMs: 1 },
      request.signal,
    );
    await expect(capturing).rejects.toMatchObject({ status: 502 });
    expect(lines).toEqual([]);
  });
});

describe('createBridgeApi', () => {
  it('reads the status from the API under the base URL', async () => {
    let requested = '';
    const api = createBridgeApi(
      'http://127.0.0.1:5151/',
      fakeFetch((url) => {
        requested = url;
        return json(status);
      }),
    );
    const result = await api.status();
    expect(requested).toBe('http://127.0.0.1:5151/api/v1/status');
    expect(result.bridge.version).toBe(status.bridge.version);
  });

  it('maps an API error to its status and message', async () => {
    const api = createBridgeApi(
      'http://bridge',
      fakeFetch(() => json({ error: { code: 'NOT_FOUND', message: 'nope' } }, 404)),
    );
    await expect(api.status()).rejects.toMatchObject({ status: 404 });
  });

  it('answers 502 when the bridge is unreachable', async () => {
    const api = createBridgeApi('http://bridge', () => Promise.reject(new Error('ECONNREFUSED')));
    await expect(api.status()).rejects.toMatchObject({ status: 502 });
  });

  it('answers 502 when the answer does not match the contract', async () => {
    const api = createBridgeApi(
      'http://bridge',
      fakeFetch(() => json({ nope: true })),
    );
    await expect(api.status()).rejects.toMatchObject({ status: 502 });
  });

  describe('sessions', () => {
    const session = sessionWith({ id: 7, name: 'checkout test', client: 'web-ui' });

    it('lists the sessions', async () => {
      const api = createBridgeApi(
        'http://bridge',
        fakeFetch(() => json({ sessions: [session], currentId: 7, outsideEntries: 4 })),
      );
      await expect(api.sessions()).resolves.toMatchObject({ currentId: 7, outsideEntries: 4 });
    });

    it('starts a session with a JSON body and names itself as the client', async () => {
      let seen: RequestInit | undefined;
      let requested = '';
      const api = createBridgeApi('http://bridge', (input, init) => {
        requested = new Request(input).url;
        seen = init;
        return Promise.resolve(json({ ...session, replaced: null }, 201));
      });
      await api.startSession({ name: 'checkout test', run: 'nightly-42' });
      expect(requested).toBe('http://bridge/api/v1/sessions');
      expect(seen?.method).toBe('POST');
      expect(seen?.body).toBe('{"name":"checkout test","run":"nightly-42"}');
      expect(seen?.headers).toMatchObject({
        'content-type': 'application/json',
        'x-sr-speech-client': 'web-ui',
        // not SvelteKit's default (the UI's own origin), which the bridge refuses on a POST
        origin: 'http://bridge',
      });
    });

    it('ends only the given session, also when the bridge says it was not current', async () => {
      let requested = '';
      const api = createBridgeApi('http://bridge', (input) => {
        requested = new Request(input).url;
        return Promise.resolve(Response.json({ ended: null }));
      });
      await expect(api.endSession(7)).resolves.toBeUndefined();
      expect(requested).toBe('http://bridge/api/v1/sessions/end?session=7');
    });
  });

  describe('config', () => {
    const config = configWith({ http: { host: '127.0.0.1' } });

    it('reads the active and the saved view and the overrides', async () => {
      const requested: string[] = [];
      const api = createBridgeApi('http://bridge', (input) => {
        const url = new Request(input).url;
        requested.push(url);
        return Promise.resolve(
          json(url.endsWith('/overrides') ? { overrides: { 'tcp.port': '--tcp-port' } } : config),
        );
      });
      await api.config('active');
      await api.config('saved');
      await expect(api.configOverrides()).resolves.toEqual({
        overrides: { 'tcp.port': '--tcp-port' },
      });
      expect(requested).toEqual([
        'http://bridge/api/v1/config?view=active',
        'http://bridge/api/v1/config?view=saved',
        'http://bridge/api/v1/config/overrides',
      ]);
    });

    it('saves a patch with a PUT and answers with the saved config', async () => {
      let seen: RequestInit | undefined;
      const api = createBridgeApi('http://bridge', (_input, init) => {
        seen = init;
        return Promise.resolve(json({ ...config, tcp: { ...config.tcp, port: 4450 } }));
      });
      const saved = await api.updateConfig({ tcp: { port: 4450 } });
      expect(saved.tcp.port).toBe(4450);
      expect(seen?.method).toBe('PUT');
      expect(seen?.body).toBe('{"tcp":{"port":4450}}');
      expect(seen?.headers).toMatchObject({
        'content-type': 'application/json',
        origin: 'http://bridge',
      });
    });

    it('keeps the setting a rejected update names', async () => {
      const api = createBridgeApi(
        'http://bridge',
        fakeFetch(() =>
          json(
            {
              error: {
                code: 'INVALID_REQUEST',
                message: 'tcp.port: the port is already in use',
                details: { field: 'tcp.port' },
              },
            },
            400,
          ),
        ),
      );
      await expect(api.updateConfig({ tcp: { port: 80 } })).rejects.toMatchObject({
        status: 400,
        body: { message: 'tcp.port: the port is already in use', field: 'tcp.port' },
      });
    });

    it('names no form field for an invalid config file', async () => {
      const message = 'Invalid setting in the config file config.json: tcp.port: out of range';
      const api = createBridgeApi(
        'http://bridge',
        fakeFetch(() =>
          json(
            {
              error: {
                code: 'CONFIG_FILE_UNUSABLE',
                message,
                details: { file: 'config.json', field: 'tcp.port' },
              },
            },
            409,
          ),
        ),
      );
      await expect(api.updateConfig({ tcp: { port: 80 } })).rejects.toMatchObject({
        status: 409,
        body: { message },
      });
      await expect(api.updateConfig({})).rejects.not.toHaveProperty('body.field');
    });
  });

  it('deletes a session with a DELETE and accepts the empty 204 answer', async () => {
    let seen: { url: string; method: string | undefined } | undefined;
    const api = createBridgeApi('http://bridge', (input, init) => {
      seen = { url: urlOf(input), method: init?.method };
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    await expect(api.deleteSession(4)).resolves.toBeUndefined();
    expect(seen).toEqual({ url: 'http://bridge/api/v1/sessions?session=4', method: 'DELETE' });
  });

  it('clears the speech of a scope with a DELETE and accepts the empty 204 answer', async () => {
    let seen: { url: string; method: string | undefined } | undefined;
    const api = createBridgeApi('http://bridge', (input, init) => {
      seen = { url: urlOf(input), method: init?.method };
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    await expect(api.clearSpeech('none')).resolves.toBeUndefined();
    expect(seen).toEqual({ url: 'http://bridge/api/v1/speech?session=none', method: 'DELETE' });
  });

  it('wipes everything with a DELETE without a session', async () => {
    let seen: { url: string; method: string | undefined } | undefined;
    const api = createBridgeApi('http://bridge', (input, init) => {
      seen = { url: urlOf(input), method: init?.method };
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    await expect(api.clearSpeech(null)).resolves.toBeUndefined();
    expect(seen).toEqual({ url: 'http://bridge/api/v1/speech', method: 'DELETE' });
  });

  it('passes the session and Last-Event-ID to the stream and returns its body', async () => {
    let seen: { url: string; headers: Headers } | undefined;
    const api = createBridgeApi('http://bridge', (input, init) => {
      seen = { url: urlOf(input), headers: new Headers(init?.headers) };
      return Promise.resolve(new Response('id: 1\n\n', { status: 200 }));
    });
    const response = await api.openSpeechStream('none', '41', new AbortController().signal);
    expect(seen?.url).toBe('http://bridge/api/v1/speech/stream?session=none');
    expect(seen?.headers.get('last-event-id')).toBe('41');
    expect(await response.text()).toBe('id: 1\n\n');
  });

  it('passes the status of a refused stream on and releases its body', async () => {
    let cancelled = false;
    const body = new ReadableStream({
      cancel() {
        cancelled = true;
      },
    });
    const api = createBridgeApi('http://bridge', () =>
      Promise.resolve(new Response(body, { status: 404 })),
    );
    await expect(api.openSpeechStream(9, null, new AbortController().signal)).rejects.toMatchObject(
      { status: 404 },
    );
    expect(cancelled).toBe(true);
  });

  it('answers 502 when the stream cannot be opened', async () => {
    const api = createBridgeApi('http://bridge', () => Promise.reject(new Error('ECONNREFUSED')));
    await expect(
      api.openSpeechStream(null, null, new AbortController().signal),
    ).rejects.toMatchObject({ status: 502 });
  });

  it('logs a stream that is refused or cannot be opened, but not one the browser gave up', async () => {
    const lines: string[] = [];
    const key = Symbol.for('screenreader-speech-capture.ui-logger');
    const globals = globalThis as Record<symbol, unknown>;
    globals[key] = { error: () => {}, warn: (line: string) => lines.push(line) };
    onTestFinished(() => {
      delete globals[key];
    });
    const open = async (fetch: typeof globalThis.fetch, signal = new AbortController().signal) => {
      const api = createBridgeApi('http://bridge', fetch);
      await expect(api.openSpeechStream(null, null, signal)).rejects.toBeDefined();
    };
    await open(() => Promise.resolve(new Response('', { status: 403 })));
    await open(() => Promise.reject(new Error('stream down')));
    await open(() => Promise.reject(new Error('gave up')), AbortSignal.abort());
    expect(lines).toEqual([
      'GET /speech/stream: refused with 403',
      'GET /speech/stream: not reachable: stream down',
    ]);
  });

  it('reads a page of a session with since and limit', async () => {
    let requested = '';
    const api = createBridgeApi(
      'http://bridge',
      fakeFetch((url) => {
        requested = url;
        return json({ entries: [], truncated: false, hasMore: false });
      }),
    );
    const list = await api.speech(4, { since: '10', limit: '500' });
    expect(new URL(requested).searchParams.toString()).toBe('since=10&limit=500&session=4');
    expect(list.hasMore).toBe(false);
  });

  it('passes on why keys cannot be pressed', async () => {
    const api = createBridgeApi(
      'http://bridge',
      fakeFetch(() => json({ error: { code: 'INPUT_DISABLED', message: 'only on Windows' } }, 409)),
    );
    const { signal } = new AbortController();
    await expect(api.captureKeys('Insert+T', {}, signal)).rejects.toMatchObject({
      status: 409,
      body: { message: 'only on Windows' },
    });
  });

  it('presses keys with a capture and returns what was spoken', async () => {
    const capture = { status: 'no-speech', startSeq: 3, entries: [], omitted: 0, truncated: false };
    let body: unknown;
    const api = createBridgeApi('http://bridge', (_input, init) => {
      body = init?.body;
      return Promise.resolve(json(capture));
    });
    const { signal } = new AbortController();
    await expect(api.captureKeys('Insert+T', { quietForMs: 100 }, signal)).resolves.toEqual(
      capture,
    );
    expect(body).toBe('{"keys":"Insert+T","capture":{"quietForMs":100}}');
  });

  it('posts a marker and returns the entry', async () => {
    const entry = {
      seq: 7,
      kind: 'marker',
      text: 'step 3',
      receivedAt: '2026-01-01T00:00:00.000Z',
      source: 'api',
      voice: null,
      connectionId: null,
      sessionId: null,
    };
    let seen: { url: string; body: unknown } | undefined;
    const api = createBridgeApi('http://bridge', (input, init) => {
      const sent = init?.body;
      seen = { url: urlOf(input), body: JSON.parse(typeof sent === 'string' ? sent : '') };
      return Promise.resolve(json(entry, 201));
    });
    const added = await api.addMarker('step 3');
    expect(seen).toEqual({ url: 'http://bridge/api/v1/markers', body: { label: 'step 3' } });
    expect(added.seq).toBe(7);
  });
});
