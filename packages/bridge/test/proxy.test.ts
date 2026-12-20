// The bridge passes the Playwright server through on its HTTP port
// (docs/usage/playwright-server.md). A fake child service in HTTP mode shows what arrives at it.
import {
  PLAYWRIGHT_PATH,
  type ErrorBodyDto,
  type StatusDto,
} from '@screenreader-speech-capture/shared';
import { once } from 'node:events';
import http from 'node:http';
import net from 'node:net';
import { describe, expect, it } from 'vitest';
import type { Bridge } from '../src/main.js';
import { eventually, freePorts, start, api, json } from './helpers.js';
import { fakeLaunch } from './processes.js';

/** A bridge with the Playwright server running as a fake. */
async function startWithServices() {
  const [playwright] = await freePorts(1);
  const ports = { playwright: playwright! };
  const bridge = await start(
    { playwright: { enabled: true, port: ports.playwright } },
    { playwrightLaunch: fakeLaunch({ args: ['--http'] }) },
  );
  await eventually(
    async () => json<StatusDto>(await fetch(api(bridge, '/status'))),
    (status) => status.bridge.state === 'ready',
  );
  return { bridge, ports };
}

const url = (bridge: Bridge, route: string) => `http://127.0.0.1:${bridge.httpPort}${route}`;

/** A plain request with exactly these headers (`fetch` won't send a foreign `Host`). */
async function request(
  bridge: Bridge,
  route: string,
  headers: http.OutgoingHttpHeaders,
): Promise<{ status: number; body: string }> {
  const req = http.request({ host: '127.0.0.1', port: bridge.httpPort, path: route, headers });
  req.end();
  const [res] = (await once(req, 'response')) as [http.IncomingMessage];
  let body = '';
  for await (const chunk of res) body += String(chunk);
  return { status: res.statusCode ?? 0, body };
}

/** A WebSocket handshake on a raw socket: the status line, the headers, and the socket. */
async function upgrade(bridge: Bridge, route: string, extra: Record<string, string> = {}) {
  const socket = net.connect(bridge.httpPort, '127.0.0.1');
  await once(socket, 'connect');
  const headers = {
    Host: `127.0.0.1:${bridge.httpPort}`,
    Upgrade: 'websocket',
    Connection: 'Upgrade',
    'Sec-WebSocket-Version': '13',
    'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
    ...extra,
  };
  const lines = Object.entries(headers).map(([name, value]) => `${name}: ${value}`);
  socket.write(`GET ${route} HTTP/1.1\r\n${lines.join('\r\n')}\r\n\r\n`);
  let text = '';
  while (!text.includes('\r\n\r\n')) {
    const [chunk] = (await once(socket, 'data')) as [Buffer];
    text += chunk.toString('latin1');
  }
  const [head, rest] = text.split('\r\n\r\n') as [string, string];
  const [statusLine, ...headerLines] = head.split('\r\n');
  const answer = Object.fromEntries(
    headerLines.map((line) => {
      const colon = line.indexOf(':');
      return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()];
    }),
  );
  return { statusLine: statusLine!, headers: answer, rest, socket };
}

describe('service proxy', () => {
  it('tunnels a WebSocket to the Playwright server at / and echoes both ways', async () => {
    const { bridge, ports } = await startWithServices();
    const { statusLine, headers, socket } = await upgrade(bridge, `${PLAYWRIGHT_PATH}?a=b`, {
      'x-playwright-launch-options': '{"headless":false}',
    });
    expect(statusLine).toBe('HTTP/1.1 101 Switching Protocols');
    expect(headers['x-seen-url']).toBe('/?a=b');
    expect(headers['x-seen-host']).toBe(`127.0.0.1:${ports.playwright}`);
    socket.write('ping');
    const [echo] = (await once(socket, 'data')) as [Buffer];
    expect(echo.toString()).toBe('ping');
    socket.destroy();
  });

  it('refuses a foreign Host and a foreign Origin, also for reads and WebSockets', async () => {
    const { bridge } = await startWithServices();
    const own = `127.0.0.1:${bridge.httpPort}`;
    const host = await request(bridge, PLAYWRIGHT_PATH, { host: 'evil.example' });
    expect(host.status).toBe(403);
    const origin = await request(bridge, PLAYWRIGHT_PATH, {
      host: own,
      origin: 'http://evil.example',
    });
    expect(origin.status).toBe(403);
    expect((JSON.parse(origin.body) as ErrorBodyDto).error.code).toBe('FORBIDDEN');

    const ws = await upgrade(bridge, PLAYWRIGHT_PATH, { Origin: 'http://evil.example' });
    expect(ws.statusLine).toBe('HTTP/1.1 403 Forbidden');
    expect((JSON.parse(ws.rest) as ErrorBodyDto).error.code).toBe('FORBIDDEN');
    ws.socket.destroy();
  });

  it('answers 503 for a disabled service, and 404 for a WebSocket elsewhere', async () => {
    const bridge = await start();
    const ws = await upgrade(bridge, PLAYWRIGHT_PATH);
    expect(ws.statusLine).toBe('HTTP/1.1 503 Service Unavailable');
    expect((JSON.parse(ws.rest) as ErrorBodyDto).error.message).toBe(
      'Playwright server is disabled',
    );
    ws.socket.destroy();

    const elsewhere = await upgrade(bridge, '/api/v1/speech/stream');
    expect(elsewhere.statusLine).toBe('HTTP/1.1 404 Not Found');
    expect((JSON.parse(elsewhere.rest) as ErrorBodyDto).error.details).toEqual({
      endpoint: 'GET /api/v1/speech/stream',
    });
    elsewhere.socket.destroy();
  });

  it('closes open WebSocket tunnels when the bridge stops', async () => {
    const { bridge } = await startWithServices();
    const { socket } = await upgrade(bridge, PLAYWRIGHT_PATH);
    const closed = once(socket, 'close');
    await bridge.stop();
    await closed;
  });
});
