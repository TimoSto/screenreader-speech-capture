import { afterEach, describe, expect, it } from 'vitest';
import { handle, handleError } from './hooks.server.js';

type Event = Parameters<typeof handle>[0]['event'];

async function run(headers: Record<string, string>, fetch: typeof globalThis.fetch) {
  const request = new Request('http://ui/ui/', { headers });
  const event = { request, route: { id: '/' }, fetch, locals: {} };
  await handle({
    event: event as unknown as Event,
    resolve: () => Promise.resolve(new Response('ok')),
  });
  return event.locals as App.Locals;
}

describe('handle', () => {
  it('marks a request from the bridge machine as local', async () => {
    expect((await run({ 'x-sr-bridge-local': '1' }, fetch)).local).toBe(true);
    expect((await run({}, fetch)).local).toBe(false);
  });

  it("gives the request a bridge API that calls through the request's own fetch", async () => {
    const requested: string[] = [];
    const locals = await run({}, (input) => {
      requested.push(new Request(input).url);
      return Promise.reject(new Error('offline'));
    });
    await expect(locals.bridge.status()).rejects.toMatchObject({ status: 502 });
    expect(requested).toEqual([expect.stringMatching(/\/api\/v1\/status$/)]);
  });
});

describe('writes to the API routes', () => {
  async function status(
    init: RequestInit,
    { route = '/api/input/keys', url = 'http://ui:5151/ui/api/input/keys' } = {},
  ): Promise<number> {
    const request = new Request(url, init);
    const event = { request, url: new URL(url), route: { id: route }, fetch, locals: {} };
    const response = await handle({
      event: event as unknown as Event,
      resolve: () => Promise.resolve(new Response('ok')),
    });
    return response.status;
  }
  const json = { 'content-type': 'application/json; charset=utf-8' };

  it("takes JSON from the UI's own origin and from a client that sends no Origin", async () => {
    const own = { ...json, origin: 'http://ui:5151' };
    expect(await status({ method: 'POST', body: '{}', headers: own })).toBe(200);
    expect(await status({ method: 'PUT', body: '{}', headers: json })).toBe(200);
    expect(await status({ method: 'DELETE', headers: { origin: 'http://ui:5151' } })).toBe(200);
  });

  it('refuses a foreign Origin, also without a body', async () => {
    const headers = { ...json, origin: 'http://evil.example' };
    expect(await status({ method: 'POST', body: '{}', headers })).toBe(403);
    expect(await status({ method: 'POST', headers: { origin: 'null' } })).toBe(403);
    expect(await status({ method: 'DELETE', headers: { origin: 'http://ui:8080' } })).toBe(403);
  });

  it('refuses a body that is not JSON', async () => {
    for (const body of ['{}', new Blob(['{}'])]) {
      expect(await status({ method: 'POST', body })).toBe(415);
    }
  });

  it('leaves reads and pages alone', async () => {
    const headers = { origin: 'http://evil.example' };
    expect(await status({ method: 'GET', headers })).toBe(200);
    expect(await status({ method: 'POST', headers }, { route: '/settings' })).toBe(200);
  });
});

describe('handleError', () => {
  const KEY = Symbol.for('screenreader-speech-capture.ui-logger');
  const global = globalThis as Record<symbol, unknown>;
  type Input = Parameters<typeof handleError>[0];

  function capture(): string[] {
    const lines: string[] = [];
    global[KEY] = { error: (m: string) => lines.push(m), warn: (m: string) => lines.push(m) };
    return lines;
  }
  afterEach(() => {
    delete global[KEY];
  });

  const event = {
    request: new Request('http://ui/ui/api/speech?contains=secret'),
    url: new URL('http://ui/ui/api/speech?contains=secret'),
  };

  it('logs an unexpected error to the bridge log, with the path but not the query', async () => {
    const lines = capture();
    const input = { kind: 'unknown', error: new TypeError('boom'), event } as unknown as Input;
    expect(await handleError(input)).toBeUndefined();
    expect(lines).toEqual(['GET /ui/api/speech: TypeError: boom']);
  });

  it("leaves app errors and SvelteKit's own (a 404) out", async () => {
    const lines = capture();
    await handleError({ kind: 'app', error: { message: 'nope' }, event } as unknown as Input);
    await handleError({
      kind: 'framework',
      error: { status: 404, message: 'Not Found' },
      event,
    } as unknown as Input);
    expect(lines).toEqual([]);
  });
});
