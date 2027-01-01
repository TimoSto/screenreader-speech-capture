import http from 'node:http';
import net from 'node:net';
import { PassThrough } from 'node:stream';
import { once } from 'node:events';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { MemoryLogger } from '../../../../test/fakes.js';
import { ServiceProxy } from './service-proxy.js';

const servers: net.Server[] = [];
afterEach(
  () =>
    void servers.splice(0).forEach((server) => {
      // A failing test can leave a response open.
      if (server instanceof http.Server) server.closeAllConnections();
      server.close();
    }),
);

/** Listens on a free loopback port and closes the server after the test. */
async function listening(server: net.Server): Promise<number> {
  servers.push(server.listen(0, '127.0.0.1'));
  await once(server, 'listening');
  return (server.address() as net.AddressInfo).port;
}

describe('ServiceProxy.forward', () => {
  it('breaks off the answer when the service dies in the middle of it', async () => {
    let service: net.Socket | undefined;
    const port = await listening(
      http.createServer((req, res) => {
        service = req.socket;
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        res.write('data: 1\n\n');
      }),
    );
    const proxy = new ServiceProxy(
      [{ name: 'svc', path: '/svc', upstreamPath: '/', target: () => ({ port }) }],
      new MemoryLogger(),
    );
    const front = await listening(
      http.createServer((req, res) => {
        proxy.match('/svc')!.forward(req, res, new URL('http://x/svc'), (error) => {
          throw error;
        });
      }),
    );
    const response = await fetch(`http://127.0.0.1:${front}/svc`);
    const reader = response.body!.getReader();
    await reader.read();

    service!.destroy();

    // Not `done`: a cut-off answer must not look like a complete one.
    await expect(reader.read()).rejects.toThrow();
  });

  it('hands a service that does not answer to the server as SERVICE_UNAVAILABLE', async () => {
    // A port that was free a moment ago: nothing listens there now.
    const closed = net.createServer();
    const port = await listening(closed);
    await new Promise<void>((resolve) => closed.close(() => resolve()));
    const logger = new MemoryLogger();
    const proxy = new ServiceProxy(
      [{ name: 'svc', path: '/svc', upstreamPath: '/', target: () => ({ port }) }],
      logger,
    );
    const failed = new Promise<unknown>((resolve) => {
      const front = http.createServer((req, res) => {
        proxy.match('/svc')!.forward(req, res, new URL('http://x/svc'), (error) => {
          res.end();
          resolve(error);
        });
      });
      void listening(front).then((at) => fetch(`http://127.0.0.1:${at}/svc`));
    });

    expect(await failed).toMatchObject({ kind: 'unavailable', message: /^svc did not answer/ });
    expect(logger.lines.some((line) => line.startsWith('warn svc: request failed'))).toBe(true);
  });

  it('does not blame the service when the client leaves before the answer', async () => {
    let service: net.Socket | undefined;
    const port = await listening(http.createServer((req) => void (service = req.socket)));
    const logger = new MemoryLogger();
    const proxy = new ServiceProxy(
      [{ name: 'svc', path: '/svc', upstreamPath: '/', target: () => ({ port }) }],
      logger,
    );
    const failures: unknown[] = [];
    const front = await listening(
      http.createServer((req, res) => {
        proxy.match('/svc')!.forward(req, res, new URL('http://x/svc'), (e) => failures.push(e));
      }),
    );
    const client = new AbortController();
    const answer = fetch(`http://127.0.0.1:${front}/svc`, { signal: client.signal });
    await vi.waitFor(() => expect(service).toBeDefined());

    client.abort();

    await expect(answer).rejects.toThrow();
    // The service's side closes after the proxy ended its request.
    await vi.waitFor(() => expect(service!.destroyed).toBe(true));
    expect(failures).toEqual([]);
    expect(logger.lines).toEqual([]);
  });

  it('throws before anything is sent when the service is not running', () => {
    const proxy = new ServiceProxy(
      [
        {
          name: 'svc',
          path: '/svc',
          upstreamPath: '/',

          target: () => ({ unavailable: 'svc is stopped' }),
        },
      ],
      new MemoryLogger(),
    );
    const call = () =>
      proxy
        .match('/svc')!
        .forward(
          {} as http.IncomingMessage,
          {} as http.ServerResponse,
          new URL('http://x/svc'),
          () => undefined,
        );
    expect(call).toThrow('svc is stopped');
  });
});

describe('ServiceProxy.upgrade', () => {
  /** A tunnel to a service on `port`, whose client is `client`. */
  function tunnel(port: number, client: PassThrough, fail: (error: unknown) => void) {
    const proxy = new ServiceProxy(
      [{ name: 'pw', path: '/pw', upstreamPath: '/', target: () => ({ port }) }],
      new MemoryLogger(),
    );
    const req = { method: 'GET', rawHeaders: ['Upgrade', 'websocket'] } as http.IncomingMessage;
    const route = proxy.match('/pw');
    if (!route) throw new Error('/pw is no route');
    route.upgrade(req, client, Buffer.alloc(0), new URL('http://x/pw'), fail);
  }

  it.each([
    ['leaves', undefined],
    // How TCP keep-alive ends the connection of a client that lost its network.
    ['vanishes', new Error('read ETIMEDOUT')],
  ])('closes the upstream connection when the client %s', async (_how, error) => {
    const accepted: net.Socket[] = [];
    let handshake = '';
    const port = await listening(
      net.createServer((socket) => {
        accepted.push(socket);
        socket.on('data', (chunk) => (handshake += String(chunk)));
      }),
    );
    const client = new PassThrough();
    tunnel(port, client, (error) => {
      throw error;
    });
    // The tunnel is up once the service has the proxy's upgrade request.
    await vi.waitFor(() => expect(handshake).toContain('\r\n\r\n'));

    client.destroy(error);

    await vi.waitFor(() => expect(accepted[0]?.destroyed).toBe(true));
  });

  // The service may never accept such a connection, so only the proxy's own socket tells.
  it('gives up the upstream connection when the client leaves before it is up', async () => {
    const port = await listening(net.createServer((socket) => socket.resume()));
    const connect = vi.spyOn(net, 'connect');
    onTestFinished(() => connect.mockRestore());
    const client = new PassThrough();
    const fail = vi.fn();
    tunnel(port, client, fail);
    const upstream = connect.mock.results[0]!.value as net.Socket;

    client.destroy();

    await vi.waitFor(() => expect(upstream.destroyed).toBe(true));
    expect(fail).not.toHaveBeenCalled();
  });

  it('closes the client connection when the service closes the tunnel', async () => {
    const accepted: net.Socket[] = [];
    const port = await listening(net.createServer((socket) => accepted.push(socket)));
    const proxy = new ServiceProxy(
      [{ name: 'pw', path: '/pw', upstreamPath: '/', target: () => ({ port }) }],
      new MemoryLogger(),
    );
    // Like a client that keeps its side open: it only closes when the proxy destroys it.
    const client = new PassThrough({ autoDestroy: false });
    const req = { method: 'GET', rawHeaders: ['Upgrade', 'websocket'] } as http.IncomingMessage;

    const route = proxy.match('/pw');
    if (!route) throw new Error('/pw is no route');
    const failures: unknown[] = [];
    route.upgrade(req, client, Buffer.alloc(0), new URL('http://x/pw'), (e) => failures.push(e));
    await vi.waitFor(() => expect(accepted).toHaveLength(1));
    // The handshake has arrived, so the tunnel is up.
    await once(accepted[0]!, 'data');
    expect(client.destroyed).toBe(false);

    // A normal close, not a reset: no `error` on the proxy's side ends the client's socket.
    accepted[0]!.end();

    await vi.waitFor(() => expect(client.destroyed).toBe(true));
    expect(failures).toEqual([]);
  });
});
