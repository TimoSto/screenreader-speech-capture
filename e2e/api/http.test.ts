import http from 'node:http';
import {
  API_PREFIX,
  API_VERSION,
  API_VERSION_HEADER,
  PLAYWRIGHT_MCP_PATH,
  PLAYWRIGHT_PATH,
} from '@screenreader-speech-capture/shared';
import { expect, it } from 'vitest';
import type { BridgeProcess } from '../support/bridge-process.js';
import { openSse } from '../support/sse.js';
import { expectError, getStatus, startSession, startTestBridge } from './helpers.js';

const FOREIGN_ORIGIN = 'http://rebind.example';

/** A request with any headers, also a `Host` of one's own, which `fetch` can't send. */
function request(
  url: string,
  { method = 'GET', headers = {} }: { method?: string; headers?: Record<string, string> } = {},
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const outgoing = http.request(url, { method, headers, agent: false }, (incoming) => {
      const chunks: Buffer[] = [];
      incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
      incoming.on('error', reject);
      incoming.on('end', () => {
        const body = Buffer.concat(chunks);
        resolve(
          new Response(body.length > 0 ? body : null, {
            status: incoming.statusCode!,
            headers: Object.entries(incoming.headers).map(([name, value]) => [name, String(value)]),
          }),
        );
      });
    });
    outgoing.on('error', reject);
    outgoing.end();
  });
}

/** `GET /status`, sent to the bridge under the host name `name`. */
function statusAs(bridge: BridgeProcess, name: string): Promise<Response> {
  const host = `${name}:${new URL(bridge.url).port}`;
  return request(`${bridge.url}${API_PREFIX}/status`, { headers: { host } });
}

it('every answer of the API carries its version, errors and the stream included', async () => {
  const bridge = await startTestBridge();
  const api = `${bridge.url}${API_PREFIX}`;
  const stream = await openSse(`${api}/speech/stream`);

  const answers: [number, Response][] = [
    [200, await fetch(`${api}/status`)],
    [200, stream.response],
    [204, await fetch(`${api}/sessions/end`, { method: 'POST' })],
    [400, await fetch(`${api}/speech?unknown=1`)],
    [403, await statusAs(bridge, 'rebind.example')],
    [404, await fetch(`${api}/nope`)],
  ];
  stream.close();

  for (const [status, response] of answers) {
    expect(response.status).toBe(status);
    expect(response.headers.get(API_VERSION_HEADER), `the ${status} answer`).toBe(API_VERSION);
  }
});

it('answers an unknown endpoint with 404 and names it', async () => {
  const bridge = await startTestBridge();

  const response = await fetch(`${bridge.url}${API_PREFIX}/nope?since=1`);

  const error = await expectError(response, 404, 'NOT_FOUND');
  expect(error.details).toEqual({ endpoint: `GET ${API_PREFIX}/nope` });
});

it('answers input it does not know with 400 and names the field', async () => {
  const bridge = await startTestBridge();
  const api = `${bridge.url}${API_PREFIX}`;
  const postMarker = (body: string) =>
    fetch(`${api}/markers`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    });

  const refused = [
    // A query parameter.
    ['sinse', await fetch(`${api}/speech?sinse=1`)],
    // A body field.
    ['colour', await postMarker(JSON.stringify({ label: 'step', colour: 'red' }))],
    // A body that isn't JSON.
    ['body', await postMarker('label=step')],
  ] as const;

  for (const [field, response] of refused) {
    const error = await expectError(response, 400, 'INVALID_REQUEST');
    expect(error.details, field).toMatchObject({ field });
  }
});

it('refuses a foreign Host with 403, unless --allowed-hosts names it', async () => {
  const bridge = await startTestBridge({ args: ['--allowed-hosts', 'vm.example'] });

  for (const name of ['127.0.0.1', 'localhost', 'vm.example']) {
    expect((await statusAs(bridge, name)).status, name).toBe(200);
  }
  const error = await expectError(await statusAs(bridge, 'rebind.example'), 403, 'FORBIDDEN');
  expect(error.details).toEqual({ host: 'rebind.example' });
});

it('refuses a change from a foreign Origin with 403, but not a read', async () => {
  const bridge = await startTestBridge();
  await startSession(bridge, 'running');
  const api = `${bridge.url}${API_PREFIX}`;
  const endSessionFrom = (origin: string) =>
    request(`${api}/sessions/end`, { method: 'POST', headers: { origin } });

  const error = await expectError(await endSessionFrom(FOREIGN_ORIGIN), 403, 'FORBIDDEN');
  expect(error.details).toEqual({ origin: FOREIGN_ORIGIN });
  expect((await getStatus(bridge)).session.current).toMatchObject({ name: 'running' });
  const read = await request(`${api}/status`, { headers: { origin: FOREIGN_ORIGIN } });
  expect(read.status).toBe(200);

  expect((await endSessionFrom(bridge.url)).status).toBe(204);
  expect((await getStatus(bridge)).session.current).toBeNull();
});

it('refuses a read that another site makes the browser send (<img src>), on every path', async () => {
  const bridge = await startTestBridge();
  const headers = { 'sec-fetch-site': 'cross-site' };
  // The slow pattern never runs: the check comes first.
  const wait = `${bridge.url}${API_PREFIX}/speech/wait?regex=${encodeURIComponent('(.*)*!')}`;

  for (const url of [
    wait,
    `${bridge.url}${PLAYWRIGHT_PATH}`,
    `${bridge.url}${PLAYWRIGHT_MCP_PATH}`,
  ]) {
    const error = await expectError(await request(url, { headers }), 403, 'FORBIDDEN');
    expect(error.details).toEqual({ fetchSite: 'cross-site' });
  }
  const own = await request(`${bridge.url}${API_PREFIX}/status`, {
    headers: { 'sec-fetch-site': 'same-origin' },
  });
  expect(own.status).toBe(200);
});

it('refuses even a read from a foreign Origin on the paths of the services', async () => {
  const bridge = await startTestBridge();

  for (const path of [PLAYWRIGHT_PATH, PLAYWRIGHT_MCP_PATH]) {
    const headers = { origin: FOREIGN_ORIGIN };
    const response = await request(`${bridge.url}${path}`, { headers });
    await expectError(response, 403, 'FORBIDDEN');
  }
});

it('answers /playwright and /playwright-mcp with 503 while the services are disabled', async () => {
  const bridge = await startTestBridge();
  const webSocket = {
    connection: 'Upgrade',
    upgrade: 'websocket',
    'sec-websocket-key': Buffer.alloc(16).toString('base64'),
    'sec-websocket-version': '13',
  };

  const answers = [
    await request(`${bridge.url}${PLAYWRIGHT_PATH}`),
    // What a Playwright client sends.
    await request(`${bridge.url}${PLAYWRIGHT_PATH}`, { headers: webSocket }),
    // What an MCP client sends.
    await request(`${bridge.url}${PLAYWRIGHT_MCP_PATH}`, { method: 'POST' }),
  ];

  for (const response of answers) {
    const error = await expectError(response, 503, 'SERVICE_UNAVAILABLE');
    expect(error.message).toContain('disabled');
  }
});

it('serves a request that asks for an h2c upgrade like any other', async () => {
  const bridge = await startTestBridge();
  const headers = {
    connection: 'Upgrade, HTTP2-Settings',
    upgrade: 'h2c',
    'http2-settings': 'AAMAAABkAAQAAP__',
  };

  const response = await request(`${bridge.url}/api/v1/status`, { headers });

  expect(response.status).toBe(200);
});
