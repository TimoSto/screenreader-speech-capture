import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, onTestFinished } from 'vitest';
import { BridgeUnreachableError } from '../../../domain/errors.js';
import { BridgeTransport } from './bridge-transport.js';
import { patientFetch } from './patient-fetch.js';

async function serve(listener: RequestListener): Promise<string> {
  const server = createServer(listener);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

const post = (signal = new AbortController().signal) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: '{"keys":"ü"}',
  signal,
});

describe('patientFetch', () => {
  it('sends the request and gives the answer as a Response', async () => {
    const url = await serve((request, response) => {
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk: string) => (body += chunk));
      request.on('end', () => {
        response.writeHead(409, { 'x-echo': `${request.method} ${request.url}` });
        response.end(body);
      });
    });
    const response = await patientFetch(`${url}/input/keys`, post());
    expect(response.status).toBe(409);
    expect(response.headers.get('x-echo')).toBe('POST /input/keys');
    await expect(response.text()).resolves.toBe('{"keys":"ü"}');
  });

  it('takes an answer without a body', async () => {
    const url = await serve((_request, response) => response.writeHead(204).end());
    await expect(patientFetch(url, post())).resolves.toMatchObject({ status: 204 });
  });

  it('rejects with the reason of its signal', async () => {
    const stop = new AbortController();
    const url = await serve(() => stop.abort(new Error('gave up')));
    await expect(patientFetch(url, post(stop.signal))).rejects.toThrow('gave up');
  });

  it('fails when the connection is lost in the body', async () => {
    const url = await serve((_request, response) => {
      response.writeHead(200, { 'content-length': '10' });
      response.write('half', () => response.destroy());
    });
    await expect(patientFetch(url, post())).rejects.toThrow('fetch failed');
  });
});

describe('BridgeTransport with a request longer than fetch waits', () => {
  const long = { input: true, timeoutMs: 300_001 };
  const answer = () => Promise.resolve(new Response('{}'));

  it('uses the patient request for it, and fetch for the others', async () => {
    const used: string[] = [];
    const transport = new BridgeTransport({
      baseUrl: () => Promise.resolve('http://vm:5151'),
      fetch: () => (used.push('fetch'), answer()),
      longFetch: () => (used.push('long'), answer()),
    });
    await transport.send('POST', '/input/keys', { timeoutMs: 300_000 });
    await transport.send('POST', '/input/keys', long);
    expect(used).toEqual(['fetch', 'long']);
  });

  it('knows that nothing was sent when the connection is refused', async () => {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    await new Promise((resolve) => server.close(resolve));
    const transport = new BridgeTransport({
      baseUrl: () => Promise.resolve(`http://127.0.0.1:${port}`),
    });
    const error = await transport.request('POST', '/input/keys', long).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BridgeUnreachableError);
    expect(error).toMatchObject({ inputMayHaveBeenSent: false });
  });
});
