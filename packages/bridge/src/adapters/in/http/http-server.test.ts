import nodeHttp from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import { API_VERSION_HEADER } from '@screenreader-speech-capture/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { accepts } from '../../../../test/helpers.js';
import { PortUnavailableError } from '../../../application/ports/out/listener.js';
import { AppError } from '../../../domain/errors.js';
import { HttpServer } from './http-server.js';
import type { PassThrough, PassThroughRoute } from './pass-through.js';
import type { UiHandler } from './ui-handler.js';

// The routes are covered by the integration tests (test/http-api.test.ts). Here: the server's
// own lifecycle, so the ports stay unused and an unknown path is enough to see who answers.
/** A port the test never calls (`never` fits every port type). */
const unused = {} as never;
const servers: HttpServer[] = [];
afterEach(() => Promise.all(servers.splice(0).map((s) => s.stop())));

function server(ui?: UiHandler, passThrough?: PassThrough) {
  const logger = new MemoryLogger();
  const http = new HttpServer({
    speech: unused,
    waits: unused,
    status: unused,
    config: unused,
    sessions: unused,
    input: unused,
    captures: unused,
    focus: unused,
    logger,
    ...(ui ? { ui } : {}),
    ...(passThrough ? { passThrough } : {}),
  });
  servers.push(http);
  return { http, logger };
}

describe('HttpServer', () => {
  it('answers on the bound port and logs it, with errors as JSON', async () => {
    const { http, logger } = server();
    const port = await http.start({ host: '127.0.0.1', port: 0, allowedHosts: [] });
    const res = await fetch(`http://127.0.0.1:${port}/api/v1/nope`);
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
    expect(logger.lines).toContain(`debug listening on http://127.0.0.1:${port}`);
  });

  it('refuses a second start', async () => {
    const { http } = server();
    await http.start({ host: '127.0.0.1', port: 0, allowedHosts: [] });
    await expect(http.start({ host: '127.0.0.1', port: 0, allowedHosts: [] })).rejects.toThrow(
      /already running/,
    );
  });

  it('rejects a port that is in use', async () => {
    const { http: other } = server();
    const taken = await other.start({ host: '127.0.0.1', port: 0, allowedHosts: [] });
    const { http } = server();
    await expect(
      http.start({ host: '127.0.0.1', port: taken, allowedHosts: [] }),
    ).rejects.toBeInstanceOf(PortUnavailableError);
  });

  it('stop() closes the port and can be called twice', async () => {
    const { http, logger } = server();
    const port = await http.start({ host: '127.0.0.1', port: 0, allowedHosts: [] });
    await http.stop();
    await http.stop();
    expect(await accepts(port)).toBe(false);
    expect(logger.lines.filter((l) => l === 'info stopped listening')).toHaveLength(1);
  });

  it('answers a request URL that does not parse with INVALID_REQUEST', async () => {
    const { http } = server();
    const port = await http.start({ host: '127.0.0.1', port: 0, allowedHosts: [] });
    const socket = net.connect(port, '127.0.0.1');
    socket.end('GET http://[ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
    let raw = '';
    for await (const chunk of socket) raw += String(chunk);
    expect(raw).toMatch(/^HTTP\/1\.1 400/);
    expect(raw).toContain('INVALID_REQUEST');
  });

  describe('Upgrade header', () => {
    const settings = { host: '127.0.0.1', port: 0, allowedHosts: [] };
    const ui: UiHandler = {
      handle: (req, res) => {
        res.end(`ui ${req.url}`);
        return Promise.resolve();
      },
      isDataPath: (pathname) => pathname.startsWith('/data/'),
    };

    async function rawRequest(port: number, upgrade: string): Promise<string> {
      const socket = net.connect(port, '127.0.0.1');
      socket.write(
        `GET /page HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade, HTTP2-Settings, close\r\n` +
          `Upgrade: ${upgrade}\r\nHTTP2-Settings: AAMAAABkAAQAAP__\r\n\r\n`,
      );
      let raw = '';
      for await (const chunk of socket) raw += String(chunk);
      return raw;
    }

    it('serves a request that asks for h2c or another non-WebSocket upgrade as usual', async () => {
      const { http } = server(ui);
      const port = await http.start(settings);
      for (const upgrade of ['h2c', 'foo/1, bar']) {
        const raw = await rawRequest(port, upgrade);
        expect(raw).toMatch(/^HTTP\/1\.1 200/);
        expect(raw).toContain('ui /page');
      }
    });

    // Node 22.21 and 24.9 brought `shouldUpgradeCallback`; before that, the body is lost.
    const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
    const keepsBody = major > 24 || (major === 24 && minor >= 9) || (major === 22 && minor >= 21);

    it.runIf(keepsBody)('keeps the body of a request that asks for h2c', async () => {
      const echo: UiHandler = {
        ...ui,
        handle: async (req, res) => {
          let body = '';
          for await (const chunk of req) body += String(chunk);
          res.end(`got ${body}`);
        },
      };
      const { http } = server(echo);
      const port = await http.start(settings);
      const socket = net.connect(port, '127.0.0.1');
      socket.write(
        'POST /page HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade, close\r\nUpgrade: h2c\r\n' +
          'Content-Length: 5\r\n\r\nhello',
      );
      let raw = '';
      for await (const chunk of socket) raw += String(chunk);
      expect(raw).toContain('got hello');
    });

    it.each(['h2c', 'websocket'])(
      'survives a client that resets the connection of a pending %s upgrade',
      async (upgrade) => {
        let pending: () => void = () => undefined;
        const arrived = new Promise<void>((resolve) => (pending = resolve));
        let gone: () => void = () => undefined;
        const closed = new Promise<void>((resolve) => (gone = resolve));
        const hold = (socket: Duplex) => {
          socket.once('close', gone);
          pending();
        };
        const waiting: UiHandler = {
          ...ui,
          handle: (req) => {
            hold(req.socket);
            return new Promise(() => undefined);
          },
        };
        const route: PassThroughRoute = {
          name: 'test',
          path: '/ws',
          scheme: 'ws',
          forward: () => undefined,
          upgrade: (_req, socket) => hold(socket),
        };
        const passThrough: PassThrough = {
          routes: [route],
          match: (pathname) => (pathname === '/ws' ? route : undefined),
        };
        const { http } = server(waiting, passThrough);
        const port = await http.start(settings);
        const uncaught: unknown[] = [];
        const onUncaught = (error: unknown) => uncaught.push(error);
        const others = process.listeners('uncaughtException');
        process.removeAllListeners('uncaughtException');
        process.on('uncaughtException', onUncaught);
        try {
          const socket = net.connect(port, '127.0.0.1');
          socket.on('error', () => undefined);
          const path = upgrade === 'websocket' ? '/ws' : '/page';
          socket.write(
            `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: ${upgrade}\r\n\r\n`,
          );
          await arrived;
          socket.resetAndDestroy();
          await closed;
          await new Promise((resolve) => setImmediate(resolve));
        } finally {
          process.off('uncaughtException', onUncaught);
          for (const listener of others) process.on('uncaughtException', listener);
        }
        expect(uncaught).toEqual([]);
        expect((await fetch(`http://127.0.0.1:${port}/api/v1/nope`)).status).toBe(404);
      },
    );

    it('closes the socket of a refused WebSocket upgrade, so stop() does not wait for it', async () => {
      const { http } = server();
      const port = await http.start(settings);
      // `allowHalfOpen`: the client doesn't close its side when the bridge ends its own.
      const socket = net.connect({ port, host: '127.0.0.1', allowHalfOpen: true });
      socket.on('error', () => undefined);
      // The client keeps its side open after the refusal.
      socket.write(
        'GET /nope HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n' +
          'Sec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
      );
      await new Promise((resolve) => socket.once('data', resolve));
      const started = Date.now();
      await http.stop();
      expect(Date.now() - started).toBeLessThan(500);
      socket.destroy();
    });
  });

  describe('web UI', () => {
    const ui: UiHandler = {
      handle: (req, res) => {
        res.end(`ui ${req.url}`);
        return Promise.resolve();
      },
      isDataPath: (pathname) => pathname.startsWith('/data/'),
    };
    const settings = { host: '127.0.0.1', port: 0, allowedHosts: [] };

    it('answers every path outside the API', async () => {
      const { http } = server(ui);
      const port = await http.start(settings);
      expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('ui /');
      expect(await (await fetch(`http://127.0.0.1:${port}/live?x=1`)).text()).toBe('ui /live?x=1');
      // Not the API prefix: `/api/v10` is the UI's.
      expect(await (await fetch(`http://127.0.0.1:${port}/api/v10`)).text()).toBe('ui /api/v10');
      // The API version header is the API's only.
      expect((await fetch(`http://127.0.0.1:${port}/`)).headers.has(API_VERSION_HEADER)).toBe(
        false,
      );
    });

    it('refuses what another site makes the browser send to the routes the UI names as data, except a navigation to a UI page', async () => {
      const { http } = server(ui);
      const port = await http.start(settings);
      // `fetch` sets `Sec-Fetch-Mode` and `-Dest` itself, so these go through `node:http`.
      const get = (path: string, headers: Record<string, string>) =>
        new Promise<{ status: number; text: string }>((resolve, reject) => {
          nodeHttp
            .get({ host: '127.0.0.1', port, path, headers }, (res) => {
              let text = '';
              res.on('data', (chunk) => (text += String(chunk)));
              res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
            })
            .on('error', reject);
        });
      const cross = { 'sec-fetch-site': 'cross-site' };
      const navigation = { ...cross, 'sec-fetch-mode': 'navigate', 'sec-fetch-dest': 'document' };

      const api = await get('/api/v1/status', cross);
      expect(api.status).toBe(403);
      expect(JSON.parse(api.text)).toMatchObject({
        error: { code: 'FORBIDDEN', details: { fetchSite: 'cross-site' } },
      });
      // The UI's data routes: the BFF calls the API without the browser's headers.
      for (const path of ['/data/speech/stream', '/data/speech', '/data/x/y']) {
        expect((await get(path, cross)).status).toBe(403);
        expect((await get(path, navigation)).status).toBe(403);
      }
      // A page, and a link from another site that opens it.
      expect((await get('/ui/', navigation)).text).toBe('ui /ui/');
      expect((await get('/assets/entry.js', cross)).status).toBe(403);
      // The UI's own requests.
      const own = { 'sec-fetch-site': 'same-origin' };
      expect((await get('/data/speech', own)).text).toBe('ui /data/speech');
    });

    it('leaves the API to the router, so an unknown API path is still a 404 error body', async () => {
      const { http } = server(ui);
      const port = await http.start(settings);
      for (const path of ['/api/v1', '/api/v1/nope']) {
        const res = await fetch(`http://127.0.0.1:${port}${path}`);
        expect(res.status).toBe(404);
        expect(await res.json()).toMatchObject({ error: { code: 'NOT_FOUND' } });
      }
    });

    it('applies the Host rules to the UI too', async () => {
      const { http } = server(ui);
      const port = await http.start(settings);
      const socket = net.connect(port, '127.0.0.1');
      socket.end('GET / HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n');
      let raw = '';
      for await (const chunk of socket) raw += String(chunk);
      expect(raw).toMatch(/^HTTP\/1\.1 403/);
    });

    it('logs where the UI is reachable, only when there is one', async () => {
      const withUi = server(ui);
      const port = await withUi.http.start(settings);
      expect(withUi.logger.lines).toContain(`debug web UI at http://127.0.0.1:${port}`);
      const without = server();
      await without.http.start(settings);
      expect(without.logger.lines.filter((l) => l.includes('web UI'))).toEqual([]);
    });

    it('answers 404 outside the API when there is no UI', async () => {
      const { http } = server();
      const port = await http.start(settings);
      expect((await fetch(`http://127.0.0.1:${port}/`)).status).toBe(404);
    });
  });

  describe('pass-through', () => {
    const settings = { host: '127.0.0.1', port: 0, allowedHosts: [] };
    const ui: UiHandler = {
      handle: (req, res) => {
        res.end(`ui ${req.url}`);
        return Promise.resolve();
      },
      isDataPath: (pathname) => pathname.startsWith('/data/'),
    };

    /**
     * Answers `/svc` itself and records what the server hands it. `throws`: fails before anything
     * is sent; `fails`: hands the failure to the server's callback.
     */
    function fakeProxy(scheme: 'ws' | 'http', failure?: 'throws' | 'fails') {
      const calls: string[] = [];
      const unavailable = new AppError('unavailable', 'svc is not running');
      const base = {
        name: 'svc',
        path: '/svc',
        forward: (...[, res, url, fail]: Parameters<PassThroughRoute['forward']>) => {
          if (failure === 'throws') throw unavailable;
          if (failure === 'fails') return fail(unavailable);
          calls.push(`forward ${url.pathname}${url.search}`);
          res.end('from svc');
        },
      };
      const route: PassThroughRoute =
        scheme === 'http'
          ? { ...base, scheme }
          : {
              ...base,
              scheme,
              upgrade: (_req, socket, _head, _url, fail) => {
                if (failure === 'fails') return fail(unavailable);
                calls.push('upgrade');
                socket.end('HTTP/1.1 101 Switching Protocols\r\n\r\n');
              },
            };
      const proxy: PassThrough = {
        routes: [route],
        match: (pathname) => (pathname === route.path ? route : undefined),
      };
      return { proxy, calls };
    }

    it('hands its paths to the proxy before the UI, and logs where they are', async () => {
      const { proxy, calls } = fakeProxy('http');
      const { http, logger } = server(ui, proxy);
      const port = await http.start(settings);
      expect(await (await fetch(`http://127.0.0.1:${port}/svc?a=1`)).text()).toBe('from svc');
      expect(await (await fetch(`http://127.0.0.1:${port}/svc/x`)).text()).toBe('ui /svc/x');
      expect(calls).toEqual(['forward /svc?a=1']);
      expect(logger.lines).toContain(`debug svc at http://127.0.0.1:${port}/svc`);
    });

    it('checks access first: a foreign origin never reaches the proxy', async () => {
      const { proxy, calls } = fakeProxy('http');
      const { http } = server(undefined, proxy);
      const port = await http.start(settings);
      // A safe method too: the services refuse a foreign origin for every method.
      const res = await fetch(`http://127.0.0.1:${port}/svc`, {
        headers: { origin: 'http://evil.example' },
      });
      expect(res.status).toBe(403);
      expect(calls).toEqual([]);
    });

    it.each(['throws', 'fails'] as const)(
      'answers what forward %s as an API error',
      async (failure) => {
        const { proxy } = fakeProxy('http', failure);
        const { http } = server(undefined, proxy);
        const port = await http.start(settings);
        const res = await fetch(`http://127.0.0.1:${port}/svc`);
        expect(res.status).toBe(503);
        expect(await res.json()).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
      },
    );

    async function handshake(port: number, path: string): Promise<string> {
      const socket = net.connect(port, '127.0.0.1');
      socket.write(
        `GET ${path} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\n` +
          'Upgrade: websocket\r\nSec-WebSocket-Version: 13\r\n' +
          'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n',
      );
      let raw = '';
      for await (const chunk of socket) raw += String(chunk);
      return raw;
    }

    it('passes a WebSocket handshake on only for a ws route', async () => {
      const ws = fakeProxy('ws');
      const withWs = server(undefined, ws.proxy);
      const wsPort = await withWs.http.start(settings);
      expect(await handshake(wsPort, '/svc')).toMatch(/^HTTP\/1\.1 101/);
      expect(await handshake(wsPort, '/other')).toMatch(/^HTTP\/1\.1 404/);
      expect(ws.calls).toEqual(['upgrade']);

      const plain = fakeProxy('http');
      const withHttp = server(undefined, plain.proxy);
      const httpPort = await withHttp.http.start(settings);
      expect(await handshake(httpPort, '/svc')).toMatch(/^HTTP\/1\.1 404/);
      expect(plain.calls).toEqual([]);
    });

    it('destroys the socket of an open tunnel when it stops', async () => {
      let tunnel: Duplex | undefined;
      const route: PassThroughRoute = {
        name: 'svc',
        path: '/svc',
        scheme: 'ws',
        forward: () => undefined,
        // Keeps the socket open, like a tunnel: only the server can end it.
        upgrade: (_req, socket) => {
          tunnel = socket;
          socket.write('HTTP/1.1 101 Switching Protocols\r\n\r\n');
        },
      };
      const { http } = server(undefined, {
        routes: [route],
        match: (pathname) => (pathname === route.path ? route : undefined),
      });
      const port = await http.start(settings);
      // `allowHalfOpen`: the client doesn't close its side when the bridge ends its own.
      const client = net.connect({ port, host: '127.0.0.1', allowHalfOpen: true });
      client.on('error', () => undefined);
      try {
        client.write(
          'GET /svc HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n',
        );
        await new Promise((resolve) => client.once('data', resolve));
        expect(tunnel?.destroyed).toBe(false);

        const stopped = http.stop();
        // At once, not after the grace period for open requests.
        expect(tunnel?.destroyed).toBe(true);
        await stopped;
      } finally {
        client.destroy();
      }
    });

    it('breaks off an open passed-through answer when it stops', async () => {
      let answer: nodeHttp.ServerResponse | undefined;
      const route: PassThroughRoute = {
        name: 'svc',
        path: '/svc',
        scheme: 'http',
        // Stays open, like MCP's event stream.
        forward: (_req, res) => {
          answer = res;
          res.writeHead(200, { 'content-type': 'text/event-stream' });
          res.write('data: 1\n\n');
        },
      };
      const { http } = server(undefined, {
        routes: [route],
        match: (pathname) => (pathname === route.path ? route : undefined),
      });
      const port = await http.start(settings);
      const res = await fetch(`http://127.0.0.1:${port}/svc`);
      const reader = res.body!.getReader();
      await reader.read();

      const stopped = http.stop();
      // At once, not after the grace period for open requests.
      expect(answer?.destroyed).toBe(true);
      // Not `done`: a cut-off answer must not look like a complete one.
      await expect(reader.read()).rejects.toThrow();
      await stopped;
    });

    it('refuses a request to pass through that comes in while it stops', async () => {
      const { proxy, calls } = fakeProxy('http');
      let release: (() => void) | undefined;
      const busy: UiHandler = {
        handle: (_req, res) => {
          release = () => res.end('ui');
          return Promise.resolve();
        },
        isDataPath: () => false,
      };
      const match = vi.fn((pathname: string) => proxy.match(pathname));
      const { http } = server(busy, { routes: proxy.routes, match });
      const port = await http.start(settings);
      const client = net.connect(port, '127.0.0.1');
      let raw = '';
      client.on('data', (chunk) => (raw += String(chunk)));
      client.write('GET / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n');
      await vi.waitFor(() => expect(release).toBeDefined());

      const stopped = http.stop();
      // The connection is still busy with the UI's answer, so the server reads on from it.
      client.write('GET /svc HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n');
      await vi.waitFor(() => expect(match).toHaveBeenCalledWith('/svc'));
      release?.();
      await stopped;
      await vi.waitFor(() => expect(raw).toContain('HTTP/1.1 503'));
      expect(calls).toEqual([]);
    });

    it('answers a failed upgrade on the socket as an API error', async () => {
      const { proxy } = fakeProxy('ws', 'fails');
      const { http } = server(undefined, proxy);
      const port = await http.start(settings);
      const answer = await handshake(port, '/svc');
      expect(answer).toMatch(/^HTTP\/1\.1 503/);
      expect(answer).toContain('SERVICE_UNAVAILABLE');
    });
  });
});
