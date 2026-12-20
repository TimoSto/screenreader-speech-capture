import http from 'node:http';
import net from 'node:net';
import {
  API_PREFIX,
  API_VERSION,
  API_VERSION_HEADER,
  checkDto,
  ErrorBodySchema,
} from '@screenreader-speech-capture/shared';
import { describe, expect, it } from 'vitest';
import { PATHS } from '../../shared/src/openapi/spec.js';
import type { Bridge } from '../src/main.js';
import { FakeWindowSystem, MemoryConfigStore, RecordingInputInjector } from './fakes.js';
import { start } from './helpers.js';

// The bridge refuses everything in a request that it would otherwise ignore
// (docs/usage/http-api.md#requests).

/**
 * A bridge that can't touch the real desktop: these tests send requests to the input endpoints, so
 * the injector and the window system are always fakes.
 */
async function safeBridge() {
  const inputInjector = new RecordingInputInjector();
  const windowSystem = new FakeWindowSystem();
  const store = new MemoryConfigStore();
  const bridge = await start({}, { inputInjector, windowSystem, store });
  return { bridge, inputInjector, windowSystem, store };
}

interface Answer {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

interface Sent {
  /** Sent as JSON with its length, also on a `GET` or `DELETE`. */
  json?: string;
  /** Sent chunked, without a length. */
  chunks?: string[];
}

/** One request with `node:http`: `fetch` can't send a body with a `GET`. */
function call(bridge: Bridge, method: string, path: string, sent: Sent = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const headers: http.OutgoingHttpHeaders = {};
    if (sent.json !== undefined) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(sent.json);
    }
    if (sent.chunks !== undefined) headers['transfer-encoding'] = 'chunked';
    const request = http.request(
      { host: '127.0.0.1', port: bridge.httpPort, method, path: API_PREFIX + path, headers },
      (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => (body += chunk));
        response.on('end', () =>
          resolve({ status: response.statusCode!, headers: response.headers, body }),
        );
      },
    );
    request.on('error', reject);
    for (const chunk of sent.chunks ?? []) request.write(chunk);
    request.end(sent.json);
  });
}

/** The whole error answer, the same as every other error of the API. */
function expectRefused(answer: Answer, field: string): void {
  expect(answer.status).toBe(400);
  expect(answer.headers['content-type']).toBe('application/json; charset=utf-8');
  expect(answer.headers[API_VERSION_HEADER.toLowerCase()]).toBe(API_VERSION);
  const checked = checkDto(ErrorBodySchema, JSON.parse(answer.body));
  expect(checked).toMatchObject({
    ok: true,
    value: { error: { code: 'INVALID_REQUEST', details: { field } } },
  });
  expect(checked.ok && checked.value.error.message).toMatch(`${field}: `);
}

const json = (body: unknown): Sent => ({ json: JSON.stringify(body) });

/** A session with one marker, and a second marker outside any session. */
async function record(bridge: Bridge) {
  await call(bridge, 'POST', '/markers', json({ label: 'outside' }));
  await call(bridge, 'POST', '/sessions', json({ name: 'running' }));
  await call(bridge, 'POST', '/markers', json({ label: 'inside' }));
}

async function recorded(bridge: Bridge) {
  const speech = await call(bridge, 'GET', '/speech');
  const sessions = await call(bridge, 'GET', '/sessions');
  return [JSON.parse(speech.body) as unknown, JSON.parse(sessions.body) as unknown];
}

describe('strict requests', () => {
  it.each<[string, string, string, Sent?]>([
    ['DELETE', '/speech?session=', 'session'],
    ['DELETE', '/speech?session', 'session'],
    ['DELETE', '/speech?sessionId=1', 'sessionId'],
    ['DELETE', '/speech?session=none&session=1', 'session'],
    ['DELETE', '/speech', 'body', json({ session: 1 })],
    ['DELETE', '/speech', 'body', { chunks: ['{"session":1}'] }],
    ['POST', '/sessions/end', 'body', json({ session: 7 })],
    ['POST', '/sessions/end?sessionId=1', 'sessionId'],
    ['POST', '/sessions/end?session=', 'session'],
    ['POST', '/sessions/end?session=current', 'session'],
    ['POST', '/sessions/end?session=none', 'session'],
    ['POST', '/sessions/end?session=1&session=1', 'session'],
    ['POST', '/sessions', 'nmae', json({ name: 'other', nmae: 'x' })],
    ['POST', '/sessions?name=other', 'name', json({ name: 'other' })],
    ['POST', '/markers', 'session', json({ label: 'x', session: 1 })],
    ['POST', '/markers', 'body', json(['x'])],
    ['GET', '/speech?since=', 'since'],
    ['GET', '/speech?limit=', 'limit'],
    ['GET', '/speech/wait?contains=inside&sessionId=7', 'sessionId'],
    ['GET', '/speech/wait?contains=inside&since=', 'since'],
    ['GET', '/speech/wait?contains=inside&normalize=', 'normalize'],
    ['GET', '/speech/stream?since=1', 'since'],
    ['GET', '/markers/latest?label=inside&session=', 'session'],
    ['GET', '/config?view=', 'view'],
    ['GET', '/status?verbose=1', 'verbose'],
    ['GET', '/speech?=x', 'query'],
  ])('refuses %s %s, naming %s, and does nothing', async (method, path, field, sent) => {
    const { bridge } = await safeBridge();
    await record(bridge);
    const before = await recorded(bridge);
    expectRefused(await call(bridge, method, path, sent), field);
    expect(await recorded(bridge)).toEqual(before);
  });

  it.each<[string, unknown, string]>([
    ['/input/keys', { keys: 'a', capture: { quietFor: 2000 } }, 'capture.quietFor'],
    ['/input/keys', { keys: 'a', delay: 100 }, 'delay'],
    ['/input/keys?delayMs=100', { keys: 'a' }, 'delayMs'],
    ['/input/click', { x: 1, y: 1, window: 'Chrome' }, 'window'],
    ['/input/click', { x: 1, y: 1, capture: { settle: 1 } }, 'capture.settle'],
    ['/input/focus', { target: 'playwright', name: 'x' }, 'name'],
  ])('sends no input for %s with %j', async (path, body, field) => {
    const { bridge, inputInjector, windowSystem } = await safeBridge();
    expectRefused(await call(bridge, 'POST', path, json(body)), field);
    expect(inputInjector.calls).toEqual([]);
    expect(windowSystem.focused).toEqual([]);
  });

  it.each<[unknown, string]>([
    [null, 'body'],
    [[], 'body'],
    [{ tcp: { port: 4450, prot: 1 } }, 'tcp.prot'],
    [{ tpc: { port: 4450 } }, 'tpc'],
  ])('saves nothing for the config patch %j', async (patch, field) => {
    const { bridge, store } = await safeBridge();
    expectRefused(await call(bridge, 'PUT', '/config', json(patch)), field);
    expect(store.saved).toBeUndefined();
  });

  const endpoints = Object.entries(PATHS).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, operation]) => ({
      method: method.toUpperCase(),
      path,
      takesBody: 'requestBody' in (operation as object),
    })),
  );

  it.each(endpoints)(
    'refuses an unknown query parameter on $method $path',
    async ({ method, path }) => {
      const { bridge } = await safeBridge();
      expectRefused(await call(bridge, method, `${path}?bogus=1`), 'bogus');
    },
  );

  it.each(endpoints.filter((endpoint) => !endpoint.takesBody))(
    'refuses a body on $method $path',
    async ({ method, path }) => {
      const { bridge } = await safeBridge();
      expectRefused(await call(bridge, method, path, json({})), 'body');
      expectRefused(await call(bridge, method, path, { chunks: ['{}'] }), 'body');
    },
  );

  it('accepts an empty chunked body where none is taken', async () => {
    const { bridge } = await safeBridge();
    expect((await call(bridge, 'POST', '/sessions/end', { chunks: [] })).status).toBe(204);
  });

  it.each(['content-length', 'chunked'])(
    'answers a large refused body (%s) and serves the next request on the connection',
    async (kind) => {
      const { bridge } = await safeBridge();
      const body = 'x'.repeat(2 * 1024 * 1024);
      const first =
        kind === 'chunked'
          ? `transfer-encoding: chunked\r\n\r\n${body.length.toString(16)}\r\n${body}\r\n0\r\n\r\n`
          : `content-length: ${body.length}\r\n\r\n${body}`;
      const host = `host: 127.0.0.1:${bridge.httpPort}\r\n`;
      const socket = net.connect(bridge.httpPort, '127.0.0.1');
      const received = await new Promise<string>((resolve, reject) => {
        let data = '';
        socket.setEncoding('utf8');
        socket.on('data', (chunk: string) => (data += chunk));
        socket.on('end', () => resolve(data));
        socket.on('error', reject);
        socket.write(`POST ${API_PREFIX}/sessions/end HTTP/1.1\r\n${host}${first}`);
        socket.write(`GET ${API_PREFIX}/status HTTP/1.1\r\n${host}connection: close\r\n\r\n`);
      });
      expect(received.match(/HTTP\/1\.1 \d{3}/g)).toEqual(['HTTP/1.1 400', 'HTTP/1.1 200']);
      expect(received).toContain('"field":"body"');
    },
  );

  it('still answers NOT_FOUND for an unknown endpoint, whatever comes with it', async () => {
    const { bridge } = await safeBridge();
    const answer = await call(bridge, 'POST', '/nope?bogus=1', json({ bogus: 1 }));
    expect(answer.status).toBe(404);
    expect(JSON.parse(answer.body)).toMatchObject({ error: { code: 'NOT_FOUND' } });
  });
});
