import http from 'node:http';
import net from 'node:net';
import { PassThrough } from 'node:stream';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { MemoryLogger } from '../../../../../test/fakes.js';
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
      [{ name: 'mcp', path: '/mcp', upstreamPath: '/', scheme: 'http', target: () => ({ port }) }],
      new MemoryLogger(),
    );
    const front = await listening(
      http.createServer((req, res) => {
        proxy.forward(proxy.match('/mcp')!, req, res, new URL('http://x/mcp'));
      }),
    );
    const response = await fetch(`http://127.0.0.1:${front}/mcp`);
    const reader = response.body!.getReader();
    await reader.read();

    service!.destroy();

    // Not `done`: a cut-off answer must not look like a complete one.
    await expect(reader.read()).rejects.toThrow();
  });
});

describe('ServiceProxy.upgrade', () => {
  it('closes the upstream connection when the client leaves', async () => {
    const accepted: net.Socket[] = [];
    const port = await listening(net.createServer((socket) => accepted.push(socket)));
    const proxy = new ServiceProxy(
      [{ name: 'pw', path: '/pw', upstreamPath: '/', scheme: 'ws', target: () => ({ port }) }],
      new MemoryLogger(),
    );
    const client = new PassThrough();
    const req = { method: 'GET', rawHeaders: ['Upgrade', 'websocket'] } as http.IncomingMessage;

    proxy.upgrade(proxy.match('/pw')!, req, client, Buffer.alloc(0), new URL('http://x/pw'));
    client.destroy();

    await new Promise<void>((resolve) => {
      const check = () => (accepted[0]?.destroyed ? resolve() : setTimeout(check, 10));
      check();
    });
    expect(accepted[0]?.destroyed).toBe(true);
  });
});
